import type { ScheduleEntity } from "./schedule.js";

export type SlotSource = "SCHEDULE" | "GROUP_DEFAULT" | "GLOBAL_DEFAULT" | "STANDBY";

export interface TimelineSchedule extends ScheduleEntity {
  targetAll: boolean;
  targetGroupIds: string[];
}

export interface TimelineGroup {
  id: string;
  priority: number;
  name: string;
  defaultPlaylistId: string | null;
}

export interface TimelineSlot {
  from: string | null;
  to: string | null;
  source: SlotSource;
  schedule_id?: string;
  playlist_id?: string;
}

/**
 * Memeriksa apakah sebuah jadwal berlaku untuk TV dengan daftar grup tertentu (DEC-021).
 */
export function isScheduleApplicable(
  schedule: Pick<TimelineSchedule, "targetAll" | "targetGroupIds">,
  clientGroupIds: string[]
): boolean {
  if (schedule.targetAll) return true;
  if (clientGroupIds.length === 0 || schedule.targetGroupIds.length === 0) return false;
  const groupSet = new Set(clientGroupIds);
  return schedule.targetGroupIds.some((gid) => groupSet.has(gid));
}

/**
 * Comparator deterministik jadwal tumpang tindih sesuai DEC-022:
 * 1. priority DESC
 * 2. spesifisitas: grup (targetAll = false) mengalahkan global (targetAll = true)
 * 3. startAt DESC
 * 4. createdAt DESC
 */
export function compareSchedules(
  a: Pick<ScheduleEntity, "priority" | "startAt" | "createdAt"> & { targetAll?: boolean },
  b: Pick<ScheduleEntity, "priority" | "startAt" | "createdAt"> & { targetAll?: boolean }
): number {
  if (b.priority !== a.priority) {
    return b.priority - a.priority;
  }

  const aSpecific = (a.targetAll ?? true) ? 0 : 1;
  const bSpecific = (b.targetAll ?? true) ? 0 : 1;
  if (bSpecific !== aSpecific) {
    return bSpecific - aSpecific;
  }

  const aStart = new Date(a.startAt).getTime();
  const bStart = new Date(b.startAt).getTime();
  if (bStart !== aStart) {
    return bStart - aStart;
  }

  const aCreated = new Date(a.createdAt).getTime();
  const bCreated = new Date(b.createdAt).getTime();
  return bCreated - aCreated;
}

/**
 * Rantai fallback saat tidak ada jadwal aktif pada segmen waktu (DEC-023):
 * 1. Default playlist grup (priority DESC, lalu name ASC)
 * 2. Default playlist global
 * 3. Layar standby
 */
export function resolveDefault(
  groups: TimelineGroup[],
  globalDefaultId: string | null
): Pick<TimelineSlot, "source" | "playlist_id"> {
  const groupsWithDefault = groups.filter((g) => Boolean(g.defaultPlaylistId));
  if (groupsWithDefault.length > 0) {
    const sorted = [...groupsWithDefault].sort((a, b) => {
      if (b.priority !== a.priority) {
        return b.priority - a.priority;
      }
      return a.name.localeCompare(b.name);
    });
    return {
      source: "GROUP_DEFAULT",
      playlist_id: sorted[0].defaultPlaylistId!,
    };
  }

  if (globalDefaultId) {
    return {
      source: "GLOBAL_DEFAULT",
      playlist_id: globalDefaultId,
    };
  }

  return { source: "STANDBY" };
}

function evaluatePoint(
  applicableSchedules: TimelineSchedule[],
  pointMs: number,
  fallback: Pick<TimelineSlot, "source" | "playlist_id">
): Omit<TimelineSlot, "from" | "to"> {
  const active = applicableSchedules.filter((s) => {
    const startMs = new Date(s.startAt).getTime();
    if (pointMs < startMs) return false;
    if (s.endAt) {
      const endMs = new Date(s.endAt).getTime();
      if (pointMs >= endMs) return false;
    }
    return true;
  });

  if (active.length === 0) {
    return { ...fallback };
  }

  active.sort(compareSchedules);
  const winner = active[0];
  return {
    source: "SCHEDULE",
    schedule_id: winner.id,
    playlist_id: winner.playlistId,
  };
}

/**
 * Membangun daftar slot timeline deterministik pada jendela [from, to) (DEC-025).
 * Segmen bersebelahan dengan hasil evaluasi sama digabung, dan ujung awal/akhir
 * memakai null agar hash manifest stabil di antara siklus polling.
 */
export function buildTimeline(input: {
  schedules: TimelineSchedule[];
  clientGroups: TimelineGroup[];
  globalDefaultPlaylistId: string | null;
  from: Date;
  to: Date;
}): TimelineSlot[] {
  const fromMs = input.from.getTime();
  const toMs = input.to.getTime();
  const clientGroupIds = input.clientGroups.map((g) => g.id);
  const fallback = resolveDefault(input.clientGroups, input.globalDefaultPlaylistId);

  const applicable = input.schedules.filter((s) => {
    if (!s.isActive) return false;
    if (!isScheduleApplicable(s, clientGroupIds)) return false;

    const startMs = new Date(s.startAt).getTime();
    const endMs = s.endAt ? new Date(s.endAt).getTime() : null;
    if (endMs !== null && endMs <= startMs) return false;

    if (toMs > fromMs) {
      if (startMs >= toMs) return false;
      if (endMs !== null && endMs <= fromMs) return false;
    }
    return true;
  });

  if (toMs <= fromMs) {
    const single = evaluatePoint(applicable, fromMs, fallback);
    return [{ from: null, to: null, ...single }];
  }

  const boundarySet = new Set<number>([fromMs, toMs]);
  for (const s of applicable) {
    const startMs = new Date(s.startAt).getTime();
    if (startMs > fromMs && startMs < toMs) {
      boundarySet.add(startMs);
    }
    if (s.endAt) {
      const endMs = new Date(s.endAt).getTime();
      if (endMs > fromMs && endMs < toMs) {
        boundarySet.add(endMs);
      }
    }
  }

  const points = Array.from(boundarySet).sort((a, b) => a - b);
  const merged: TimelineSlot[] = [];

  for (let i = 0; i < points.length - 1; i++) {
    const segStart = points[i];
    const segEnd = points[i + 1];
    const evaluated = evaluatePoint(applicable, segStart, fallback);

    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.source === evaluated.source &&
      prev.schedule_id === evaluated.schedule_id &&
      prev.playlist_id === evaluated.playlist_id
    ) {
      prev.to = new Date(segEnd).toISOString();
    } else {
      merged.push({
        from: new Date(segStart).toISOString(),
        to: new Date(segEnd).toISOString(),
        ...evaluated,
      });
    }
  }

  if (merged.length > 0) {
    merged[0].from = null;
    merged[merged.length - 1].to = null;
  }

  return merged;
}

/**
 * Memilih slot timeline yang berlaku pada waktu `now` (from <= now < to).
 */
export function selectCurrentSlot(slots: TimelineSlot[], now: Date = new Date()): TimelineSlot | null {
  if (!slots || slots.length === 0) return null;
  const nowMs = now.getTime();

  for (const slot of slots) {
    const fromOk = slot.from === null || new Date(slot.from).getTime() <= nowMs;
    const toOk = slot.to === null || nowMs < new Date(slot.to).getTime();
    if (fromOk && toOk) {
      return slot;
    }
  }

  return null;
}
