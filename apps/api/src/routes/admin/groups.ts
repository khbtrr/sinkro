import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../prisma.js";
import { requireRole } from "../../middlewares/auth.js";
import { ApiError } from "../../middlewares/errorHandler.js";
import {
  CreateGroupSchema,
  UpdateGroupSchema,
  UpdateGroupMembersSchema,
} from "@sinkro/shared";

export const adminGroupsRouter = Router();

const UuidParamSchema = z.string().uuid("ID grup harus berformat UUID");

/**
 * GET /api/v1/admin/groups
 * Daftar grup TV beserta jumlah anggota, daftar ID anggota, dan nama default playlist.
 */
adminGroupsRouter.get("/", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const groups = await prisma.clientGroup.findMany({
      include: {
        defaultPlaylist: {
          select: { id: true, name: true },
        },
        members: {
          select: { clientId: true },
        },
      },
      orderBy: [{ priority: "desc" }, { name: "asc" }],
    });

    const data = groups.map((g) => ({
      id: g.id,
      name: g.name,
      priority: g.priority,
      default_playlist_id: g.defaultPlaylistId,
      default_playlist_name: g.defaultPlaylist?.name || null,
      member_count: g.members.length,
      member_ids: g.members.map((m) => m.clientId),
      created_at: g.createdAt.toISOString(),
    }));

    res.status(200).json({ data, meta: { viewer_role: req.user!.role } });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/admin/groups
 * Membuat grup TV baru (DEC-021, DEC-023).
 */
adminGroupsRouter.post("/", requireRole(["ADMIN"]), async (req, res, next) => {
  try {
    const input = CreateGroupSchema.parse(req.body);

    const existingName = await prisma.clientGroup.findUnique({
      where: { name: input.name },
    });
    if (existingName) {
      throw new ApiError(409, "CONFLICT", `Nama grup "${input.name}" sudah digunakan`);
    }

    if (input.default_playlist_id) {
      const playlist = await prisma.playlist.findUnique({
        where: { id: input.default_playlist_id },
      });
      if (!playlist) {
        throw new ApiError(404, "NOT_FOUND", "Default playlist yang dipilih tidak ditemukan");
      }
    }

    const created = await prisma.clientGroup.create({
      data: {
        name: input.name,
        priority: input.priority,
        defaultPlaylistId: input.default_playlist_id ?? null,
      },
      include: {
        defaultPlaylist: { select: { id: true, name: true } },
      },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "GROUP_CREATE",
        targetType: "CLIENT_GROUP",
        targetId: created.id,
        detail: {
          name: created.name,
          priority: created.priority,
          default_playlist_id: created.defaultPlaylistId,
        },
      },
    });

    res.status(201).json({
      data: {
        id: created.id,
        name: created.name,
        priority: created.priority,
        default_playlist_id: created.defaultPlaylistId,
        default_playlist_name: created.defaultPlaylist?.name || null,
        member_count: 0,
        member_ids: [],
        created_at: created.createdAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/v1/admin/groups/:id
 * Mengubah nama, prioritas, atau default playlist grup.
 */
adminGroupsRouter.patch("/:id", requireRole(["ADMIN"]), async (req, res, next) => {
  try {
    const groupId = UuidParamSchema.parse(req.params.id);
    const input = UpdateGroupSchema.parse(req.body);

    const existing = await prisma.clientGroup.findUnique({
      where: { id: groupId },
    });
    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Grup TV tidak ditemukan");
    }

    if (input.name !== undefined && input.name !== existing.name) {
      const clash = await prisma.clientGroup.findUnique({
        where: { name: input.name },
      });
      if (clash) {
        throw new ApiError(409, "CONFLICT", `Nama grup "${input.name}" sudah digunakan`);
      }
    }

    if (input.default_playlist_id) {
      const playlist = await prisma.playlist.findUnique({
        where: { id: input.default_playlist_id },
      });
      if (!playlist) {
        throw new ApiError(404, "NOT_FOUND", "Default playlist yang dipilih tidak ditemukan");
      }
    }

    const updateData: {
      name?: string;
      priority?: number;
      defaultPlaylistId?: string | null;
    } = {};
    if (input.name !== undefined) updateData.name = input.name;
    if (input.priority !== undefined) updateData.priority = input.priority;
    if (input.default_playlist_id !== undefined) {
      updateData.defaultPlaylistId = input.default_playlist_id;
    }

    const updated = await prisma.clientGroup.update({
      where: { id: groupId },
      data: updateData,
      include: {
        defaultPlaylist: { select: { id: true, name: true } },
        members: { select: { clientId: true } },
      },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "GROUP_UPDATE",
        targetType: "CLIENT_GROUP",
        targetId: groupId,
        detail: updateData,
      },
    });

    res.status(200).json({
      data: {
        id: updated.id,
        name: updated.name,
        priority: updated.priority,
        default_playlist_id: updated.defaultPlaylistId,
        default_playlist_name: updated.defaultPlaylist?.name || null,
        member_count: updated.members.length,
        member_ids: updated.members.map((m) => m.clientId),
        created_at: updated.createdAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/admin/groups/:id/members
 * Mengganti seluruh anggota perangkat TV pada grup secara transaksional.
 */
adminGroupsRouter.put("/:id/members", requireRole(["ADMIN"]), async (req, res, next) => {
  try {
    const groupId = UuidParamSchema.parse(req.params.id);
    const input = UpdateGroupMembersSchema.parse(req.body);
    const uniqueClientIds = Array.from(new Set(input.client_ids));

    const existing = await prisma.clientGroup.findUnique({
      where: { id: groupId },
    });
    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Grup TV tidak ditemukan");
    }

    if (uniqueClientIds.length > 0) {
      const foundClients = await prisma.client.findMany({
        where: { id: { in: uniqueClientIds } },
        select: { id: true },
      });
      if (foundClients.length !== uniqueClientIds.length) {
        throw new ApiError(404, "NOT_FOUND", "Satu atau lebih perangkat TV tidak ditemukan");
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.clientGroupMember.deleteMany({
        where: { groupId },
      });
      if (uniqueClientIds.length > 0) {
        await tx.clientGroupMember.createMany({
          data: uniqueClientIds.map((clientId) => ({
            groupId,
            clientId,
          })),
        });
      }
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "GROUP_MEMBERS_UPDATE",
        targetType: "CLIENT_GROUP",
        targetId: groupId,
        detail: {
          group_name: existing.name,
          member_count: uniqueClientIds.length,
          client_ids: uniqueClientIds,
        },
      },
    });

    res.status(200).json({
      data: {
        group_id: groupId,
        member_count: uniqueClientIds.length,
        member_ids: uniqueClientIds,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/v1/admin/groups/:id
 * Menghapus grup TV. Menolak dengan 409 jika grup menjadi satu-satunya target sebuah jadwal.
 */
adminGroupsRouter.delete("/:id", requireRole(["ADMIN"]), async (req, res, next) => {
  try {
    const groupId = UuidParamSchema.parse(req.params.id);

    const existing = await prisma.clientGroup.findUnique({
      where: { id: groupId },
    });
    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Grup TV tidak ditemukan");
    }

    const schedulesTargetingGroup = await prisma.schedule.findMany({
      where: {
        targetAll: false,
        targets: {
          some: { groupId },
        },
      },
      include: {
        targets: { select: { groupId: true } },
      },
    });

    const blockingSchedules = schedulesTargetingGroup.filter((s) => s.targets.length === 1);
    if (blockingSchedules.length > 0) {
      const names = blockingSchedules.map((s) => s.name).join(", ");
      throw new ApiError(
        409,
        "CONFLICT",
        `Grup tidak dapat dihapus karena merupakan satu-satunya target pada jadwal: ${names}`,
        {
          schedules: blockingSchedules.map((s) => ({ id: s.id, name: s.name })),
        }
      );
    }

    await prisma.clientGroup.delete({
      where: { id: groupId },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "GROUP_DELETE",
        targetType: "CLIENT_GROUP",
        targetId: groupId,
        detail: { name: existing.name },
      },
    });

    res.status(200).json({
      data: {
        id: groupId,
        deleted: true,
      },
    });
  } catch (err) {
    next(err);
  }
});
