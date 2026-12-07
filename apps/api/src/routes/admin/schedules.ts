import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../prisma.js";
import { requireRole } from "../../middlewares/auth.js";
import { ApiError } from "../../middlewares/errorHandler.js";
import {
  buildWeekScheduleSlots,
  CreateScheduleSchema,
  expandSchedulesToWindow,
  getScheduleStatusLabel,
  getWibParts,
  normalizeDateOnlyStr,
  resolveActiveSchedule,
  simulateBroadcastAt,
  UpdateScheduleSchema,
  validateSchedulePayload,
  type RecurrenceScheduleInput,
  type TimelineGroup,
} from "@sinkro/shared";

export const adminSchedulesRouter = Router();

const UuidSchema = z.string().uuid("Parameter ID harus berformat UUID");
const DateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format parameter week harus YYYY-MM-DD");

function toDateOnlyDbValue(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function serializeSchedule(s: {
  id: string;
  name: string;
  playlistId: string;
  scheduleType: "ONCE" | "WEEKLY";
  startAt: Date | null;
  endAt: Date | null;
  daysOfWeek: number[];
  dailyStartTime: string | null;
  dailyEndTime: string | null;
  validFrom: Date | null;
  validUntil: Date | null;
  priority: number;
  isActive: boolean;
  targetAll: boolean;
  createdAt: Date;
  createdBy: string | null;
  playlist: { name: string };
  targets: Array<{ group: { id: string; name: string } }>;
}, now: Date) {
  const sortedDays = [...s.daysOfWeek].sort((a, b) => a - b);
  return {
    id: s.id,
    name: s.name,
    playlist_id: s.playlistId,
    playlist_name: s.playlist.name,
    schedule_type: s.scheduleType,
    start_at: s.startAt ? s.startAt.toISOString() : null,
    end_at: s.endAt ? s.endAt.toISOString() : null,
    days_of_week: sortedDays,
    daily_start_time: s.dailyStartTime,
    daily_end_time: s.dailyEndTime,
    valid_from: normalizeDateOnlyStr(s.validFrom),
    valid_until: normalizeDateOnlyStr(s.validUntil),
    priority: s.priority,
    is_active: s.isActive,
    target_all: s.targetAll,
    targets: s.targets.map((t) => ({ id: t.group.id, name: t.group.name })),
    status_label: getScheduleStatusLabel(
      {
        scheduleType: s.scheduleType,
        startAt: s.startAt,
        endAt: s.endAt,
        daysOfWeek: sortedDays,
        dailyStartTime: s.dailyStartTime,
        dailyEndTime: s.dailyEndTime,
        validFrom: s.validFrom,
        validUntil: s.validUntil,
        isActive: s.isActive,
      },
      now
    ),
    created_at: s.createdAt.toISOString(),
    created_by: s.createdBy,
  };
}

function toRecurrenceInputs(
  rows: Array<{
    id: string;
    name: string;
    playlistId: string;
    scheduleType: "ONCE" | "WEEKLY";
    startAt: Date | null;
    endAt: Date | null;
    daysOfWeek: number[];
    dailyStartTime: string | null;
    dailyEndTime: string | null;
    validFrom: Date | null;
    validUntil: Date | null;
    priority: number;
    isActive: boolean;
    targetAll: boolean;
    createdAt: Date;
    targets: Array<{ groupId: string }>;
  }>
): RecurrenceScheduleInput[] {
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    playlistId: s.playlistId,
    scheduleType: s.scheduleType,
    startAt: s.startAt,
    endAt: s.endAt,
    daysOfWeek: s.daysOfWeek,
    dailyStartTime: s.dailyStartTime,
    dailyEndTime: s.dailyEndTime,
    validFrom: s.validFrom,
    validUntil: s.validUntil,
    priority: s.priority,
    isActive: s.isActive,
    targetAll: s.targetAll,
    targetGroupIds: s.targets.map((t) => t.groupId),
    createdAt: s.createdAt,
  }));
}

/**
 * GET /api/v1/admin/schedules
 * Menampilkan seluruh daftar jadwal tayang (ONCE & WEEKLY) beserta status penayangan dan target grup.
 */
adminSchedulesRouter.get("/", requireRole(["ADMIN", "OPERATOR"]), async (_req, res, next) => {
  try {
    const schedules = await prisma.schedule.findMany({
      include: {
        playlist: {
          select: { id: true, name: true },
        },
        targets: {
          include: {
            group: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
    });

    const now = new Date();
    const data = schedules.map((s) => serializeSchedule(s, now));

    res.status(200).json({ data });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/admin/schedules/active
 * Deprecated: dipertahankan untuk kompatibilitas regresi, ikut mengevaluasi jadwal WEEKLY global.
 */
adminSchedulesRouter.get("/active", requireRole(["ADMIN", "OPERATOR"]), async (_req, res, next) => {
  try {
    const now = new Date();
    const nextHour = new Date(now.getTime() + 3600 * 1000);

    const allSchedules = await prisma.schedule.findMany({
      where: {
        isActive: true,
        targetAll: true,
      },
      include: {
        targets: true,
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

    const occurrences = expandSchedulesToWindow(toRecurrenceInputs(allSchedules), now, nextHour);
    const activeOcc = resolveActiveSchedule(occurrences, now);
    const activeSource = activeOcc ? allSchedules.find((s) => s.id === activeOcc.id) : null;

    if (activeOcc && activeSource) {
      res.status(200).json({
        data: {
          mode: "SCHEDULED",
          schedule: {
            id: activeSource.id,
            name: activeSource.name,
            start_at: String(activeOcc.startAt),
            end_at: activeOcc.endAt ? String(activeOcc.endAt) : null,
            priority: activeSource.priority,
          },
          playlist: {
            id: activeSource.playlist.id,
            name: activeSource.playlist.name,
            version: activeSource.playlist.version,
            items: activeSource.playlist.items,
          },
        },
      });
      return;
    }

    const defaultPlaylist = await prisma.playlist.findFirst({
      where: { isDefault: true },
      include: {
        items: {
          orderBy: { position: "asc" },
          include: { media: true },
        },
      },
    });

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
 * GET /api/v1/admin/schedules/timeline
 * Mengembalikan blok Timeline Mingguan (Senin..Minggu WIB) beserta daftar jadwal tertimpa (DEC-032, DEC-038).
 */
adminSchedulesRouter.get("/timeline", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const rawWeek = typeof req.query.week === "string" ? req.query.week.trim() : "";
    const weekDateStr = rawWeek ? DateOnlySchema.parse(rawWeek) : getWibParts(new Date()).dateStr;

    const rawGroupId = typeof req.query.group_id === "string" ? req.query.group_id.trim() : "";
    let perspectiveGroups: TimelineGroup[] = [];
    let selectedGroup: { id: string; name: string } | null = null;

    if (rawGroupId) {
      const groupId = UuidSchema.parse(rawGroupId);
      const grp = await prisma.clientGroup.findUnique({ where: { id: groupId } });
      if (!grp) {
        throw new ApiError(404, "NOT_FOUND", "Grup TV tidak ditemukan");
      }
      selectedGroup = { id: grp.id, name: grp.name };
      perspectiveGroups = [
        {
          id: grp.id,
          name: grp.name,
          priority: grp.priority,
          defaultPlaylistId: grp.defaultPlaylistId,
        },
      ];
    }

    const [activeSchedules, globalDefault, allPlaylists] = await Promise.all([
      prisma.schedule.findMany({
        where: { isActive: true },
        include: { targets: true },
      }),
      prisma.playlist.findFirst({
        where: { isDefault: true },
        select: { id: true, name: true },
      }),
      prisma.playlist.findMany({
        select: { id: true, name: true },
      }),
    ]);

    const playlistNameMap = new Map(allPlaylists.map((p) => [p.id, p.name]));

    const timeline = buildWeekScheduleSlots({
      schedules: toRecurrenceInputs(activeSchedules),
      clientGroups: perspectiveGroups,
      globalDefaultPlaylistId: globalDefault?.id ?? null,
      weekDateStr,
    });

    res.status(200).json({
      data: {
        week_start: timeline.week_start,
        week_end: timeline.week_end,
        perspective: selectedGroup
          ? { type: "GROUP", group_id: selectedGroup.id, group_name: selectedGroup.name }
          : { type: "GLOBAL", group_id: null, group_name: "Semua TV (Global)" },
        fallback: {
          ...timeline.fallback,
          playlist_name: timeline.fallback.playlist_id
            ? playlistNameMap.get(timeline.fallback.playlist_id) || null
            : null,
        },
        days: timeline.days.map((d) => ({
          ...d,
          blocks: d.blocks.map((b) => ({
            ...b,
            winner: {
              ...b.winner,
              playlist_name: playlistNameMap.get(b.winner.playlist_id) || "Playlist",
            },
            overridden: b.overridden.map((o) => ({
              ...o,
              playlist_name: playlistNameMap.get(o.playlist_id) || "Playlist",
            })),
          })),
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/admin/schedules/preview
 * Simulasi tayangan untuk TV spesifik, Grup TV, atau Global pada waktu tertentu (DEC-032, DEC-039).
 */
adminSchedulesRouter.get("/preview", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const rawAt = typeof req.query.at === "string" ? req.query.at.trim() : "";
    const at = rawAt ? new Date(rawAt) : new Date();
    if (Number.isNaN(at.getTime())) {
      throw new ApiError(400, "VALIDATION_ERROR", "Parameter waktu simulasi (at) tidak valid");
    }

    const rawClientId = typeof req.query.client_id === "string" ? req.query.client_id.trim() : "";
    const rawGroupId = typeof req.query.group_id === "string" ? req.query.group_id.trim() : "";
    if (rawClientId && rawGroupId) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Pilih salah satu target simulasi: client_id atau group_id"
      );
    }

    let targetGroups: TimelineGroup[] = [];
    let targetDescriptor: {
      type: "CLIENT" | "GROUP" | "GLOBAL";
      id: string | null;
      name: string;
      groups: Array<{ id: string; name: string }>;
    } = {
      type: "GLOBAL",
      id: null,
      name: "Semua TV (Global)",
      groups: [],
    };

    if (rawClientId) {
      const clientId = UuidSchema.parse(rawClientId);
      const client = await prisma.client.findUnique({
        where: { id: clientId },
        include: { groups: { include: { group: true } } },
      });
      if (!client) {
        throw new ApiError(404, "NOT_FOUND", "Perangkat TV tidak ditemukan");
      }
      targetGroups = client.groups.map((m) => ({
        id: m.group.id,
        name: m.group.name,
        priority: m.group.priority,
        defaultPlaylistId: m.group.defaultPlaylistId,
      }));
      targetDescriptor = {
        type: "CLIENT",
        id: client.id,
        name: client.deviceName || "TV Tanpa Nama",
        groups: client.groups.map((m) => ({ id: m.group.id, name: m.group.name })),
      };
    } else if (rawGroupId) {
      const groupId = UuidSchema.parse(rawGroupId);
      const group = await prisma.clientGroup.findUnique({ where: { id: groupId } });
      if (!group) {
        throw new ApiError(404, "NOT_FOUND", "Grup TV tidak ditemukan");
      }
      targetGroups = [
        {
          id: group.id,
          name: group.name,
          priority: group.priority,
          defaultPlaylistId: group.defaultPlaylistId,
        },
      ];
      targetDescriptor = {
        type: "GROUP",
        id: group.id,
        name: group.name,
        groups: [{ id: group.id, name: group.name }],
      };
    }

    const [activeSchedules, globalDefault, allPlaylists] = await Promise.all([
      prisma.schedule.findMany({
        where: { isActive: true },
        include: { targets: true },
      }),
      prisma.playlist.findFirst({
        where: { isDefault: true },
        select: { id: true },
      }),
      prisma.playlist.findMany({
        select: { id: true, name: true },
      }),
    ]);

    const playlistNameMap = new Map(allPlaylists.map((p) => [p.id, p.name]));

    const sim = simulateBroadcastAt({
      schedules: toRecurrenceInputs(activeSchedules),
      clientGroups: targetGroups,
      globalDefaultPlaylistId: globalDefault?.id ?? null,
      at,
    });

    const winnerPlaylist = sim.playlist_id
      ? await prisma.playlist.findUnique({
          where: { id: sim.playlist_id },
          include: {
            items: {
              orderBy: { position: "asc" },
              include: {
                media: {
                  select: { id: true, title: true, type: true },
                },
              },
            },
          },
        })
      : null;

    res.status(200).json({
      data: {
        at: at.toISOString(),
        target: targetDescriptor,
        source: sim.source,
        winning_group: sim.winning_group,
        winner_schedule: sim.winner_schedule
          ? {
              ...sim.winner_schedule,
              playlist_name: playlistNameMap.get(sim.winner_schedule.playlist_id) || "Playlist",
            }
          : null,
        playlist: winnerPlaylist
          ? {
              id: winnerPlaylist.id,
              name: winnerPlaylist.name,
              version: winnerPlaylist.version,
              items: winnerPlaylist.items.map((it) => ({
                media_id: it.media.id,
                title: it.media.title,
                type: it.media.type,
                position: it.position,
                duration_sec: it.durationSec,
              })),
            }
          : null,
        overridden_schedules: sim.overridden_schedules.map((o) => ({
          ...o,
          playlist_name: playlistNameMap.get(o.playlist_id) || "Playlist",
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/admin/schedules
 * Membuat jadwal tayang baru (ONCE atau WEEKLY, DEC-024, DEC-035, DEC-036).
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

    const uniqueGroupIds = input.target_all ? [] : Array.from(new Set(input.group_ids));
    if (!input.target_all) {
      const foundGroups = await prisma.clientGroup.findMany({
        where: { id: { in: uniqueGroupIds } },
        select: { id: true },
      });
      if (foundGroups.length !== uniqueGroupIds.length) {
        throw new ApiError(404, "NOT_FOUND", "Satu atau lebih grup TV target tidak ditemukan");
      }
    }

    const isWeekly = input.schedule_type === "WEEKLY";
    const sortedUniqueDays = isWeekly
      ? Array.from(new Set(input.days_of_week)).sort((a, b) => a - b)
      : [];

    const created = await prisma.schedule.create({
      data: {
        name: input.name,
        playlistId: input.playlist_id,
        scheduleType: input.schedule_type,
        startAt: isWeekly ? null : new Date(input.start_at!),
        endAt: isWeekly ? null : input.end_at ? new Date(input.end_at) : null,
        daysOfWeek: sortedUniqueDays,
        dailyStartTime: isWeekly ? input.daily_start_time! : null,
        dailyEndTime: isWeekly ? input.daily_end_time! : null,
        validFrom: isWeekly ? toDateOnlyDbValue(input.valid_from) : null,
        validUntil: isWeekly ? toDateOnlyDbValue(input.valid_until) : null,
        priority: input.priority,
        isActive: input.is_active,
        targetAll: input.target_all,
        createdBy: req.user!.userId,
        targets:
          uniqueGroupIds.length > 0
            ? {
                create: uniqueGroupIds.map((groupId) => ({ groupId })),
              }
            : undefined,
      },
      include: {
        playlist: { select: { id: true, name: true } },
        targets: {
          include: {
            group: { select: { id: true, name: true } },
          },
        },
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
          schedule_type: created.scheduleType,
          playlist_name: playlist.name,
          start_at: created.startAt?.toISOString() || null,
          end_at: created.endAt?.toISOString() || null,
          days_of_week: created.daysOfWeek,
          daily_start_time: created.dailyStartTime,
          daily_end_time: created.dailyEndTime,
          valid_from: normalizeDateOnlyStr(created.validFrom),
          valid_until: normalizeDateOnlyStr(created.validUntil),
          priority: created.priority,
          target_all: created.targetAll,
          group_ids: uniqueGroupIds,
        },
      },
    });

    res.status(201).json({
      data: serializeSchedule(created, new Date()),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/v1/admin/schedules/:id
 * Memperbarui data, konversi ONCE <-> WEEKLY, target grup, atau status aktif jadwal.
 */
adminSchedulesRouter.patch("/:id", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const scheduleId = UuidSchema.parse(req.params.id);
    const input = UpdateScheduleSchema.parse(req.body);

    const existing = await prisma.schedule.findUnique({
      where: { id: scheduleId },
      include: { targets: { select: { groupId: true } } },
    });

    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Jadwal tidak ditemukan");
    }

    if (input.playlist_id) {
      const pl = await prisma.playlist.findUnique({ where: { id: input.playlist_id } });
      if (!pl) {
        throw new ApiError(404, "NOT_FOUND", "Playlist yang dipilih tidak ditemukan");
      }
    }

    const nextType = input.schedule_type ?? existing.scheduleType;
    const nextTargetAll = input.target_all ?? existing.targetAll;
    const nextGroupIds = nextTargetAll
      ? []
      : input.group_ids !== undefined
      ? Array.from(new Set(input.group_ids))
      : existing.targets.map((t) => t.groupId);

    const mergedForValidation = {
      schedule_type: nextType,
      start_at:
        nextType === "ONCE"
          ? input.start_at !== undefined
            ? input.start_at
            : existing.startAt?.toISOString() ?? null
          : null,
      end_at:
        nextType === "ONCE"
          ? input.end_at !== undefined
            ? input.end_at
            : existing.endAt?.toISOString() ?? null
          : null,
      days_of_week:
        nextType === "WEEKLY"
          ? input.days_of_week !== undefined
            ? input.days_of_week
            : existing.daysOfWeek
          : [],
      daily_start_time:
        nextType === "WEEKLY"
          ? input.daily_start_time !== undefined
            ? input.daily_start_time
            : existing.dailyStartTime
          : null,
      daily_end_time:
        nextType === "WEEKLY"
          ? input.daily_end_time !== undefined
            ? input.daily_end_time
            : existing.dailyEndTime
          : null,
      valid_from:
        nextType === "WEEKLY"
          ? input.valid_from !== undefined
            ? input.valid_from
            : normalizeDateOnlyStr(existing.validFrom)
          : null,
      valid_until:
        nextType === "WEEKLY"
          ? input.valid_until !== undefined
            ? input.valid_until
            : normalizeDateOnlyStr(existing.validUntil)
          : null,
      target_all: nextTargetAll,
      group_ids: nextGroupIds,
    };

    const issues: z.ZodIssue[] = [];
    validateSchedulePayload(mergedForValidation, {
      addIssue: (issue) => {
        issues.push({
          ...issue,
          path: issue.path ?? [],
          message: issue.message ?? "Data jadwal tidak valid",
        } as z.ZodIssue);
      },
      path: [],
    });
    if (issues.length > 0) {
      throw new z.ZodError(issues);
    }

    if (!nextTargetAll && input.group_ids !== undefined) {
      const foundGroups = await prisma.clientGroup.findMany({
        where: { id: { in: nextGroupIds } },
        select: { id: true },
      });
      if (foundGroups.length !== nextGroupIds.length) {
        throw new ApiError(404, "NOT_FOUND", "Satu atau lebih grup TV target tidak ditemukan");
      }
    }

    const isWeekly = nextType === "WEEKLY";
    const sortedUniqueDays = isWeekly
      ? Array.from(new Set(mergedForValidation.days_of_week)).sort((a, b) => a - b)
      : [];

    const updateData = {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.playlist_id !== undefined ? { playlistId: input.playlist_id } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
      scheduleType: nextType,
      targetAll: nextTargetAll,
      startAt: isWeekly ? null : new Date(mergedForValidation.start_at!),
      endAt: isWeekly
        ? null
        : mergedForValidation.end_at
        ? new Date(mergedForValidation.end_at)
        : null,
      daysOfWeek: sortedUniqueDays,
      dailyStartTime: isWeekly ? mergedForValidation.daily_start_time! : null,
      dailyEndTime: isWeekly ? mergedForValidation.daily_end_time! : null,
      validFrom: isWeekly ? toDateOnlyDbValue(mergedForValidation.valid_from) : null,
      validUntil: isWeekly ? toDateOnlyDbValue(mergedForValidation.valid_until) : null,
    };

    const shouldReplaceTargets = nextTargetAll || input.group_ids !== undefined;

    const updated = await prisma.$transaction(async (tx) => {
      if (shouldReplaceTargets) {
        await tx.scheduleTarget.deleteMany({ where: { scheduleId } });
        if (nextGroupIds.length > 0) {
          await tx.scheduleTarget.createMany({
            data: nextGroupIds.map((groupId) => ({ scheduleId, groupId })),
          });
        }
      }

      return tx.schedule.update({
        where: { id: scheduleId },
        data: updateData,
        include: {
          playlist: { select: { id: true, name: true } },
          targets: {
            include: {
              group: { select: { id: true, name: true } },
            },
          },
        },
      });
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "SCHEDULE_UPDATE",
        targetType: "SCHEDULE",
        targetId: scheduleId,
        detail: {
          schedule_type: updated.scheduleType,
          is_active: updated.isActive,
          priority: updated.priority,
          target_all: updated.targetAll,
          group_ids: nextGroupIds,
        },
      },
    });

    res.status(200).json({
      data: serializeSchedule(updated, new Date()),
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
    const scheduleId = UuidSchema.parse(req.params.id);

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
