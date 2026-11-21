import { Router } from "express";
import { prisma } from "../../prisma.js";
import { requireRole } from "../../middlewares/auth.js";
import { ApiError } from "../../middlewares/errorHandler.js";
import {
  CreatePlaylistSchema,
  UpdatePlaylistItemsSchema,
} from "@sinkro/shared";

export const adminPlaylistsRouter = Router();

/**
 * GET /api/v1/admin/playlists
 * Menampilkan daftar seluruh playlist.
 */
adminPlaylistsRouter.get("/", requireRole(["ADMIN", "OPERATOR"]), async (_req, res, next) => {
  try {
    const playlists = await prisma.playlist.findMany({
      include: {
        items: {
          select: {
            durationSec: true,
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    const data = playlists.map((p) => {
      const itemCount = p.items.length;
      const totalDurationSec = p.items.reduce((sum, item) => sum + item.durationSec, 0);

      return {
        id: p.id,
        name: p.name,
        version: p.version,
        is_default: p.isDefault,
        item_count: itemCount,
        total_duration_sec: totalDurationSec,
        updated_at: p.updatedAt.toISOString(),
      };
    });

    res.status(200).json({ data });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/admin/playlists
 * Membuat playlist baru.
 */
adminPlaylistsRouter.post("/", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const input = CreatePlaylistSchema.parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      if (input.is_default) {
        // Hanya boleh ada satu playlist default (DEC-016)
        await tx.playlist.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.playlist.create({
        data: {
          name: input.name,
          isDefault: input.is_default ?? false,
          version: 1,
        },
      });
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "PLAYLIST_CREATE",
        targetType: "PLAYLIST",
        targetId: created.id,
        detail: { name: created.name, is_default: created.isDefault },
      },
    });

    res.status(201).json({
      data: {
        id: created.id,
        name: created.name,
        version: created.version,
        is_default: created.isDefault,
        updated_at: created.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/admin/playlists/:id
 * Menampilkan detail playlist beserta urutan media.
 */
adminPlaylistsRouter.get("/:id", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const playlistId = String(req.params.id);

    const playlist = await prisma.playlist.findUnique({
      where: { id: playlistId },
      include: {
        items: {
          orderBy: { position: "asc" },
          include: {
            media: true,
          },
        },
      },
    });

    if (!playlist) {
      throw new ApiError(404, "NOT_FOUND", "Playlist tidak ditemukan");
    }

    res.status(200).json({
      data: {
        id: playlist.id,
        name: playlist.name,
        version: playlist.version,
        is_default: playlist.isDefault,
        updated_at: playlist.updatedAt.toISOString(),
        items: playlist.items.map((item) => ({
          id: item.id,
          media_id: item.mediaId,
          position: item.position,
          duration_sec: item.durationSec,
          media: {
            id: item.media.id,
            title: item.media.title,
            type: item.media.type,
            filename: item.media.filename,
            size_bytes: item.media.sizeBytes,
            duration_sec: (item.media as any).durationSec || (item.media as any).duration_sec || null,
            sha256: item.media.sha256,
            download_url: `/api/v1/client/media/${item.media.id}/content`,
          },
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/admin/playlists/:id/items
 * Memperbarui seluruh susunan item media secara transaksional (menaikkan version + 1).
 */
adminPlaylistsRouter.put("/:id/items", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const playlistId = String(req.params.id);
    const input = UpdatePlaylistItemsSchema.parse(req.body);

    // Validasi keunikan posisi
    const positions = input.items.map((i) => i.position);
    const uniquePositions = new Set(positions);
    if (uniquePositions.size !== positions.length) {
      throw new ApiError(
        409,
        "CONFLICT",
        "Setiap item dalam playlist harus memiliki posisi urutan yang unik (tidak boleh ada posisi duplikat)."
      );
    }

    // Pastikan playlist ada
    const existing = await prisma.playlist.findUnique({
      where: { id: playlistId },
    });

    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Playlist tidak ditemukan");
    }

    // Pastikan seluruh media_id valid
    const mediaIds = input.items.map((i) => i.media_id);
    const validMediaCount = await prisma.media.count({
      where: { id: { in: mediaIds } },
    });

    if (validMediaCount !== new Set(mediaIds).size) {
      throw new ApiError(400, "VALIDATION_ERROR", "Satu atau lebih media yang dipilih tidak ditemukan di database.");
    }

    // Transaksi penggantian seluruh urutan item + inkremen version
    const updated = await prisma.$transaction(async (tx) => {
      // Hapus item lama
      await tx.playlistItem.deleteMany({
        where: { playlistId },
      });

      // Tambahkan item baru
      if (input.items.length > 0) {
        await tx.playlistItem.createMany({
          data: input.items.map((item) => ({
            playlistId,
            mediaId: item.media_id,
            position: item.position,
            durationSec: item.duration_sec,
          })),
        });
      }

      // Naikkan version playlist (DEC-016)
      return tx.playlist.update({
        where: { id: playlistId },
        data: {
          version: { increment: 1 },
        },
        include: {
          items: {
            orderBy: { position: "asc" },
            include: { media: true },
          },
        },
      });
    });

    // Audit log
    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "PLAYLIST_ITEMS_UPDATE",
        targetType: "PLAYLIST",
        targetId: playlistId,
        detail: {
          new_version: updated.version,
          item_count: updated.items.length,
        },
      },
    });

    res.status(200).json({
      data: {
        id: updated.id,
        name: updated.name,
        version: updated.version,
        is_default: updated.isDefault,
        updated_at: updated.updatedAt.toISOString(),
        items: updated.items.map((item) => ({
          id: item.id,
          position: item.position,
          duration_sec: item.durationSec,
          media_id: item.mediaId,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/v1/admin/playlists/:id/default
 * Mengatur atau melepas status playlist default (DEC-016).
 */
adminPlaylistsRouter.patch("/:id/default", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const playlistId = String(req.params.id);
    const isDefault = Boolean(req.body.is_default);

    const updated = await prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.playlist.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.playlist.update({
        where: { id: playlistId },
        data: { isDefault },
      });
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "PLAYLIST_SET_DEFAULT",
        targetType: "PLAYLIST",
        targetId: playlistId,
        detail: { is_default: isDefault },
      },
    });

    res.status(200).json({
      data: {
        id: updated.id,
        name: updated.name,
        is_default: updated.isDefault,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/v1/admin/playlists/:id
 * Menghapus playlist (hanya jika tidak digunakan dalam jadwal aktif).
 */
adminPlaylistsRouter.delete("/:id", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const playlistId = String(req.params.id);

    const playlist = await prisma.playlist.findUnique({
      where: { id: playlistId },
      include: {
        schedules: {
          where: { isActive: true },
        },
      },
    });

    if (!playlist) {
      throw new ApiError(404, "NOT_FOUND", "Playlist tidak ditemukan");
    }

    if (playlist.schedules.length > 0) {
      const scheduleNames = playlist.schedules.map((s) => s.name);
      throw new ApiError(
        409,
        "CONFLICT",
        `Playlist tidak dapat dihapus karena masih digunakan dalam ${scheduleNames.length} jadwal aktif: ${scheduleNames.join(", ")}.`
      );
    }

    await prisma.playlist.delete({
      where: { id: playlistId },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "PLAYLIST_DELETE",
        targetType: "PLAYLIST",
        targetId: playlistId,
        detail: { name: playlist.name },
      },
    });

    res.status(200).json({
      data: {
        id: playlistId,
        deleted: true,
      },
    });
  } catch (err) {
    next(err);
  }
});
