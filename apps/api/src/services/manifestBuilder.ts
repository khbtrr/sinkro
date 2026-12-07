import { prisma } from "../prisma.js";
import {
  buildTimeline,
  expandSchedulesToWindow,
  SYSTEM_LIMITS,
  type ManifestV2PlaylistEntry,
  type RecurrenceScheduleInput,
  type TimelineGroup,
  type TimelineSlot,
} from "@sinkro/shared";

export interface LoadedClientTimeline {
  now: Date;
  to: Date;
  slots: TimelineSlot[];
  playlists: Record<string, ManifestV2PlaylistEntry>;
}

/**
 * Memuat grup client, jadwal ONCE & WEEKLY dalam jendela [now, now + windowHours),
 * default playlist global, lalu menyusun timeline slot dan kamus playlist terpakai.
 */
export async function loadClientTimeline(
  clientId: string,
  now: Date = new Date(),
  windowHours?: number
): Promise<LoadedClientTimeline> {
  const hours =
    windowHours ??
    (Number(process.env.MANIFEST_WINDOW_HOURS) || SYSTEM_LIMITS.MANIFEST_WINDOW_HOURS);
  const to = new Date(now.getTime() + hours * 3600 * 1000);

  const [memberships, candidateSchedules, globalDefault] = await Promise.all([
    prisma.clientGroupMember.findMany({
      where: { clientId },
      include: { group: true },
    }),
    prisma.schedule.findMany({
      where: {
        isActive: true,
        OR: [
          {
            scheduleType: "ONCE",
            startAt: { lt: to },
            OR: [{ endAt: null }, { endAt: { gt: now } }],
          },
          {
            scheduleType: "WEEKLY",
          },
        ],
      },
      include: { targets: true },
    }),
    prisma.playlist.findFirst({
      where: { isDefault: true },
      select: { id: true },
    }),
  ]);

  const clientGroups: TimelineGroup[] = memberships.map((m) => ({
    id: m.group.id,
    name: m.group.name,
    priority: m.group.priority,
    defaultPlaylistId: m.group.defaultPlaylistId,
  }));

  const recurrenceInputs: RecurrenceScheduleInput[] = candidateSchedules.map((s) => ({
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

  const expandedOccurrences = expandSchedulesToWindow(recurrenceInputs, now, to);

  const rawSlots = buildTimeline({
    schedules: expandedOccurrences,
    clientGroups,
    globalDefaultPlaylistId: globalDefault?.id ?? null,
    from: now,
    to,
  });

  const referencedIds = Array.from(
    new Set(rawSlots.map((s) => s.playlist_id).filter((id): id is string => Boolean(id)))
  );

  const playlistRecords =
    referencedIds.length > 0
      ? await prisma.playlist.findMany({
          where: { id: { in: referencedIds } },
          include: {
            items: {
              orderBy: { position: "asc" },
              include: { media: true },
            },
          },
        })
      : [];

  const playlists: Record<string, ManifestV2PlaylistEntry> = {};
  for (const pl of playlistRecords) {
    playlists[pl.id] = {
      name: pl.name,
      version: pl.version,
      items: pl.items.map((item) => ({
        media_id: item.media.id,
        title: item.media.title,
        type: item.media.type,
        sha256: item.media.sha256,
        size_bytes: item.media.sizeBytes,
        download_url: `/api/v1/client/media/${item.media.id}/content`,
        duration_seconds: item.durationSec,
        position: item.position,
        text_content: item.media.textContent,
      })),
    };
  }

  const slots: TimelineSlot[] = rawSlots.map((slot) => {
    if (slot.playlist_id && !playlists[slot.playlist_id]) {
      return { from: slot.from, to: slot.to, source: "STANDBY" };
    }
    return slot;
  });

  return { now, to, slots, playlists };
}
