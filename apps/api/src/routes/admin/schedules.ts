import { Router } from "express";
import { prisma } from "../../prisma.js";
import { requireRole } from "../../middlewares/auth.js";
import { ApiError } from "../../middlewares/errorHandler.js";
import {
  CreateScheduleSchema,
  resolveActiveSchedule,
  getScheduleStatusLabel,
} from "@sinkro/shared";

export const adminSchedulesRouter = Router();

/**
 * GET /api/v1/admin/schedules
 * Menampilkan seluruh daftar jadwal tayang beserta status penayangan.
 */
adminSchedulesRouter.get("/", requireRole(["ADMIN", "OPERATOR"]), async (_req, res, next) => {
  try {
    const schedules = await prisma.schedule.findMany({
      include: {
        playlist: {
          select: {
            id: true,
            name: true,
            version: true,
            isDefault: true,
          },
        },
      },
      orderBy: [{ priority: "desc" }, { startAt: "desc" }],
    });

    const now = new Date();
    const data = schedules.map((s) => ({
      id: s.id,
      name: s.name,
      playlist_id: s.playlistId,
      playlist_name: s.playlist.name,
      start_at: s.startAt.toISOString(),
      end_at: s.endAt ? s.endAt.toISOString() : null,
      priority: s.priority,
      is_active: s.isActive,
      status_label: getScheduleStatusLabel(s, now),
      created_at: s.createdAt.toISOString(),
      created_by: s.createdBy,
    }));

    res.status(200).json({ data });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/admin/schedules/active
 * Mengambil jadwal tayang yang sedang aktif saat ini berdasarkan aturan deterministik (DEC-015).
 */
adminSchedulesRouter.get("/active", requireRole(["ADMIN", "OPERATOR"]), async (_req, res, next) => {
  try {
    const now = new Date();

    const allSchedules = await prisma.schedule.findMany({
      where: {
        isActive: true,
        startAt: { lte: now },
      },
      include: {
        playlist: {
          include: {
            items: {
              orderBy: { position: "asc" },
              include: { media: true },
            },
          },
        },
      },
    });

    const activeSchedule = resolveActiveSchedule(allSchedules, now);

    // Ambil juga playlist default jika tidak ada jadwal aktif (DEC-016)
    const defaultPlaylist = await prisma.playlist.findFirst({
      where: { isDefault: true },
      include: {
        items: {
          orderBy: { position: "asc" },
          include: { media: true },
        },
      },
    });

    if (activeSchedule) {
      res.status(200).json({
        data: {
          mode: "SCHEDULED",
          schedule: {
            id: activeSchedule.id,
            name: activeSchedule.name,
            start_at: activeSchedule.startAt.toISOString(),
            end_at: activeSchedule.endAt ? activeSchedule.endAt.toISOString() : null,
            priority: activeSchedule.priority,
          },
          playlist: {
            id: activeSchedule.playlist.id,
            name: activeSchedule.playlist.name,
            version: activeSchedule.playlist.version,
            items: activeSchedule.playlist.items,
          },
        },
      });
      return;
    }

    res.status(200).json({
      data: {
        mode: defaultPlaylist ? "DEFAULT_FALLBACK" : "NONE",
        schedule: null,
        playlist: defaultPlaylist
          ? {
              id: defaultPlaylist.id,
              name: defaultPlaylist.name,
              version: defaultPlaylist.version,
              items: defaultPlaylist.items,
            }
          : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/admin/schedules
 * Membuat jadwal tayang baru (DEC-003, DEC-014, DEC-015).
 */
adminSchedulesRouter.post("/", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const input = CreateScheduleSchema.parse(req.body);

    const playlist = await prisma.playlist.findUnique({
      where: { id: input.playlist_id },
    });

    if (!playlist) {
      throw new ApiError(404, "NOT_FOUND", "Playlist yang dipilih tidak ditemukan");
    }

    const created = await prisma.schedule.create({
      data: {
        name: input.name,
        playlistId: input.playlist_id,
        startAt: new Date(input.start_at),
        endAt: input.end_at ? new Date(input.end_at) : null,
        priority: input.priority,
        isActive: input.is_active,
        createdBy: req.user!.userId,
      },
      include: {
        playlist: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "SCHEDULE_CREATE",
        targetType: "SCHEDULE",
        targetId: created.id,
        detail: {
          name: created.name,
          playlist_name: playlist.name,
          start_at: created.startAt.toISOString(),
          end_at: created.endAt?.toISOString() || null,
          priority: created.priority,
        },
      },
    });

    res.status(201).json({
      data: {
        id: created.id,
        name: created.name,
        playlist_id: created.playlistId,
        playlist_name: created.playlist.name,
        start_at: created.startAt.toISOString(),
        end_at: created.endAt ? created.endAt.toISOString() : null,
        priority: created.priority,
        is_active: created.isActive,
        created_at: created.createdAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/v1/admin/schedules/:id
 * Memperbarui data atau mengaktifkan/menonaktifkan jadwal.
 */
adminSchedulesRouter.patch("/:id", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const scheduleId = String(req.params.id);

    const existing = await prisma.schedule.findUnique({
      where: { id: scheduleId },
    });

    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Jadwal tidak ditemukan");
    }

    const updateData: any = {};
    if (typeof req.body.is_active === "boolean") updateData.isActive = req.body.is_active;
    if (typeof req.body.priority === "number") updateData.priority = req.body.priority;
    if (req.body.name) updateData.name = String(req.body.name);
    if (req.body.start_at) updateData.startAt = new Date(req.body.start_at);
    if (req.body.end_at !== undefined) {
      updateData.endAt = req.body.end_at ? new Date(req.body.end_at) : null;
    }
    if (req.body.playlist_id) updateData.playlistId = String(req.body.playlist_id);

    const updated = await prisma.schedule.update({
      where: { id: scheduleId },
      data: updateData,
      include: { playlist: true },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "SCHEDULE_UPDATE",
        targetType: "SCHEDULE",
        targetId: scheduleId,
        detail: updateData,
      },
    });

    res.status(200).json({
      data: {
        id: updated.id,
        name: updated.name,
        playlist_id: updated.playlistId,
        playlist_name: updated.playlist.name,
        start_at: updated.startAt.toISOString(),
        end_at: updated.endAt ? updated.endAt.toISOString() : null,
        priority: updated.priority,
        is_active: updated.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/v1/admin/schedules/:id
 * Menghapus jadwal tayang.
 */
adminSchedulesRouter.delete("/:id", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const scheduleId = String(req.params.id);

    const existing = await prisma.schedule.findUnique({
      where: { id: scheduleId },
    });

    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Jadwal tidak ditemukan");
    }

    await prisma.schedule.delete({
      where: { id: scheduleId },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "SCHEDULE_DELETE",
        targetType: "SCHEDULE",
        targetId: scheduleId,
        detail: { name: existing.name },
      },
    });

    res.status(200).json({
      data: {
        id: scheduleId,
        deleted: true,
      },
    });
  } catch (err) {
    next(err);
  }
});
