import {
  compareSchedules,
  isScheduleApplicable,
  resolveDefault,
  type SlotSource,
  type TimelineGroup,
  type TimelineSchedule,
} from "./timeline.js";

export const WIB_OFFSET_MS = 7 * 3600 * 1000;

export type ScheduleType = "ONCE" | "WEEKLY";

export interface RecurrenceScheduleInput {
  id: string;
  name: string;
  playlistId: string;
  scheduleType?: ScheduleType;
  startAt?: Date | string | null;
  endAt?: Date | string | null;
  daysOfWeek?: number[];
  dailyStartTime?: string | null;
  dailyEndTime?: string | null;
  validFrom?: Date | string | null;
  validUntil?: Date | string | null;
  priority: number;
  isActive: boolean;
  targetAll: boolean;
  targetGroupIds: string[];
  createdAt: Date | string;
}

export interface ExpandedOccurrence extends TimelineSchedule {
  scheduleType: ScheduleType;
}

export interface OverriddenScheduleEntry {
  schedule_id: string;
  name: string;
  schedule_type: ScheduleType;
  playlist_id: string;
  priority: number;
  target_all: boolean;
  start_at: string;
  end_at: string | null;
  reason: string;
}

export interface SimulationWinnerSchedule {
  schedule_id: string;
  name: string;
  schedule_type: ScheduleType;
  playlist_id: string;
  priority: number;
  target_all: boolean;
  start_at: string;
  end_at: string | null;
}

export interface SimulationResult {
  source: SlotSource;
  playlist_id?: string;
  winning_group?: { id: string; name: string; priority: number } | null;
  winner_schedule: SimulationWinnerSchedule | null;
  overridden_schedules: OverriddenScheduleEntry[];
}

export interface DayTimelineBlock {
  date: string;
  iso_day: number;
  from: string;
  to: string;
  start_minute: number;
  end_minute: number;
  winner: SimulationWinnerSchedule;
  overridden: OverriddenScheduleEntry[];
}

export interface WeekDayTimeline {
  date: string;
  iso_day: number;
  blocks: DayTimelineBlock[];
}

export interface WeekTimelineResult {
  week_start: string;
  week_end: string;
  fallback: {
    source: SlotSource;
    playlist_id?: string;
    winning_group?: { id: string; name: string; priority: number } | null;
  };
  days: WeekDayTimeline[];
}

/**
 * Mengonversi string "HH:mm" menjadi menit dari pukul 00:00 (0..1440).
 * Nilai "24:00" hanya sah bila allowEndOfDay bernilai true.
 */
export function parseTimeHmToMinutes(
  hm: string | null | undefined,
  allowEndOfDay = false
): number | null {
  if (!hm || typeof hm !== "string") return null;
  const match = /^(\d{2}):(\d{2})$/.exec(hm.trim());
  if (!match) return null;

  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh === 24 && mm === 0) {
    return allowEndOfDay ? 1440 : null;
  }
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

/**
 * Menormalisasi input Date (@db.Date UTC midnight) atau string tanggal ke "YYYY-MM-DD".
 */
export function normalizeDateOnlyStr(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString().slice(0, 10);
  }
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    return val.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * Mengekstrak komponen kalender WIB (Asia/Jakarta, UTC+7) secara deterministik tanpa bergantung timezone OS.
 */
export function getWibParts(date: Date): {
  dateStr: string;
  isoDay: number;
  minuteOfDay: number;
} {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth() + 1;
  const d = shifted.getUTCDate();
  const dateStr = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const jsDay = shifted.getUTCDay();
  const isoDay = jsDay === 0 ? 7 : jsDay;
  const minuteOfDay = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  return { dateStr, isoDay, minuteOfDay };
}

/**
 * Menambahkan sejumlah hari pada string tanggal "YYYY-MM-DD".
 */
export function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 0, 0, 0, 0));
  return dt.toISOString().slice(0, 10);
}

/**
 * Mengembalikan hari ISO (1=Senin .. 7=Minggu) dari string tanggal kalender "YYYY-MM-DD".
 */
export function getIsoDayFromDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const jsDay = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0)).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

/**
 * Menormalisasi tanggal kalender "YYYY-MM-DD" ke hari Senin pada minggu kalender yang sama.
 */
export function getMondayOfWibWeek(dateStr: string): string {
  const isoDay = getIsoDayFromDateStr(dateStr);
  return addDaysToDateStr(dateStr, -(isoDay - 1));
}

/**
 * Mengonversi tanggal kalender WIB "YYYY-MM-DD" dan menit harian (0..1440) menjadi objek Date UTC.
 */
export function wibDateMinutesToUtc(dateStr: string, minutes: number): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utcMidnightWibMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0) - WIB_OFFSET_MS;
  return new Date(utcMidnightWibMs + minutes * 60 * 1000);
}

/**
 * Mengekspansi jadwal ONCE dan WEEKLY yang aktif menjadi kemunculan konkret di jendela [from, to) (DEC-024, DEC-036, DEC-037).
 */
export function expandSchedulesToWindow(
  schedules: RecurrenceScheduleInput[],
  from: Date,
  to: Date
): ExpandedOccurrence[] {
  const fromMs = from.getTime();
  const toMs = to.getTime();
  const occurrences: ExpandedOccurrence[] = [];

  const startScanDate = getWibParts(from).dateStr;
  const endScanDate = getWibParts(new Date(Math.max(fromMs, toMs))).dateStr;

  for (const s of schedules) {
    if (!s.isActive) continue;
    const type: ScheduleType = s.scheduleType ?? "ONCE";

    if (type === "ONCE") {
      if (!s.startAt) continue;
      const startMs = new Date(s.startAt).getTime();
      if (Number.isNaN(startMs)) continue;
      const endMs = s.endAt ? new Date(s.endAt).getTime() : null;
      if (endMs !== null && (Number.isNaN(endMs) || endMs <= startMs)) continue;

      if (toMs > fromMs) {
        if (startMs >= toMs) continue;
        if (endMs !== null && endMs <= fromMs) continue;
      } else {
        if (startMs > fromMs) continue;
        if (endMs !== null && endMs <= fromMs) continue;
      }

      occurrences.push({
        id: s.id,
        name: s.name,
        playlistId: s.playlistId,
        scheduleType: "ONCE",
        startAt: new Date(startMs).toISOString(),
        endAt: endMs !== null ? new Date(endMs).toISOString() : null,
        priority: s.priority,
        isActive: true,
        targetAll: s.targetAll,
        targetGroupIds: s.targetGroupIds,
        createdAt: s.createdAt,
      });
      continue;
    }

    // WEEKLY
    const days = s.daysOfWeek ?? [];
    if (days.length === 0) continue;

    const startMin = parseTimeHmToMinutes(s.dailyStartTime, false);
    const endMin = parseTimeHmToMinutes(s.dailyEndTime, true);
    if (startMin === null || endMin === null || endMin <= startMin) continue;

    const validFromStr = normalizeDateOnlyStr(s.validFrom);
    const validUntilStr = normalizeDateOnlyStr(s.validUntil);
    if (validFromStr && validUntilStr && validUntilStr < validFromStr) continue;

    const daySet = new Set(days);
    let currDate = startScanDate;
    let safetyCounter = 0;

    while (currDate <= endScanDate && safetyCounter < 400) {
      safetyCounter++;
      if (validUntilStr && currDate > validUntilStr) {
        break;
      }

      if (!validFromStr || currDate >= validFromStr) {
        const isoDay = getIsoDayFromDateStr(currDate);
        if (daySet.has(isoDay)) {
          const occStart = wibDateMinutesToUtc(currDate, startMin);
          const occEnd = wibDateMinutesToUtc(currDate, endMin);
          const occStartMs = occStart.getTime();
          const occEndMs = occEnd.getTime();

          const overlaps =
            toMs > fromMs
              ? occStartMs < toMs && occEndMs > fromMs
              : occStartMs <= fromMs && occEndMs > fromMs;

          if (overlaps) {
            occurrences.push({
              id: s.id,
              name: s.name,
              playlistId: s.playlistId,
              scheduleType: "WEEKLY",
              startAt: occStart.toISOString(),
              endAt: occEnd.toISOString(),
              priority: s.priority,
              isActive: true,
              targetAll: s.targetAll,
              targetGroupIds: s.targetGroupIds,
              createdAt: s.createdAt,
            });
          }
        }
      }

      currDate = addDaysToDateStr(currDate, 1);
    }
  }

  return occurrences;
}

/**
 * Menjelaskan alasan mengapa kandidat jadwal kalah terhadap pemenang berdasarkan urutan DEC-022 & DEC-037.
 */
export function explainLossReason(
  winner: Pick<TimelineSchedule, "priority" | "targetAll" | "startAt" | "createdAt">,
  loser: Pick<TimelineSchedule, "priority" | "targetAll" | "startAt" | "createdAt">
): string {
  if (winner.priority !== loser.priority) {
    return `Kalah prioritas (${loser.priority} < ${winner.priority})`;
  }

  const winnerSpec = winner.targetAll ? 0 : 1;
  const loserSpec = loser.targetAll ? 0 : 1;
  if (winnerSpec !== loserSpec) {
    return `Jadwal global dikalahkan oleh jadwal spesifik grup pada prioritas yang sama (${winner.priority})`;
  }

  const wStart = new Date(winner.startAt).getTime();
  const lStart = new Date(loser.startAt).getTime();
  if (wStart !== lStart) {
    return "Waktu mulai kemunculan lebih awal dibanding jadwal pemenang";
  }

  return "Dibuat lebih awal dibanding jadwal pemenang";
}

function resolveDefaultWithGroup(
  groups: TimelineGroup[],
  globalDefaultId: string | null
): {
  source: SlotSource;
  playlist_id?: string;
  winning_group: { id: string; name: string; priority: number } | null;
} {
  const groupsWithDefault = groups.filter((g) => Boolean(g.defaultPlaylistId));
  if (groupsWithDefault.length > 0) {
    const sorted = [...groupsWithDefault].sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.name.localeCompare(b.name);
    });
    const top = sorted[0];
    return {
      source: "GROUP_DEFAULT",
      playlist_id: top.defaultPlaylistId!,
      winning_group: { id: top.id, name: top.name, priority: top.priority },
    };
  }

  const base = resolveDefault(groups, globalDefaultId);
  return {
    ...base,
    winning_group: null,
  };
}

/**
 * Menyimulasikan apa yang tayang pada waktu `at` beserta seluruh kandidat aktif yang kalah (DEC-032, DEC-039).
 */
export function simulateBroadcastAt(input: {
  schedules: RecurrenceScheduleInput[];
  clientGroups: TimelineGroup[];
  globalDefaultPlaylistId: string | null;
  at: Date;
}): SimulationResult {
  const atMs = input.at.getTime();
  const clientGroupIds = input.clientGroups.map((g) => g.id);

  const expanded = expandSchedulesToWindow(
    input.schedules,
    input.at,
    new Date(atMs + 1000)
  );

  const activeApplicable = expanded.filter((occ) => {
    if (!isScheduleApplicable(occ, clientGroupIds)) return false;
    const startMs = new Date(occ.startAt).getTime();
    if (atMs < startMs) return false;
    if (occ.endAt) {
      const endMs = new Date(occ.endAt).getTime();
      if (atMs >= endMs) return false;
    }
    return true;
  });

  if (activeApplicable.length === 0) {
    const fb = resolveDefaultWithGroup(input.clientGroups, input.globalDefaultPlaylistId);
    return {
      source: fb.source,
      playlist_id: fb.playlist_id,
      winning_group: fb.winning_group,
      winner_schedule: null,
      overridden_schedules: [],
    };
  }

  activeApplicable.sort(compareSchedules);
  const winner = activeApplicable[0];
  const losers = activeApplicable.slice(1);

  return {
    source: "SCHEDULE",
    playlist_id: winner.playlistId,
    winning_group: null,
    winner_schedule: {
      schedule_id: winner.id,
      name: winner.name,
      schedule_type: winner.scheduleType,
      playlist_id: winner.playlistId,
      priority: winner.priority,
      target_all: winner.targetAll,
      start_at: String(winner.startAt),
      end_at: winner.endAt ? String(winner.endAt) : null,
    },
    overridden_schedules: losers.map((l) => ({
      schedule_id: l.id,
      name: l.name,
      schedule_type: l.scheduleType,
      playlist_id: l.playlistId,
      priority: l.priority,
      target_all: l.targetAll,
      start_at: String(l.startAt),
      end_at: l.endAt ? String(l.endAt) : null,
      reason: explainLossReason(winner, l),
    })),
  };
}

/**
 * Membangun blok pemenang efektif dan daftar jadwal tertimpa untuk 7 hari kalender WIB (Senin..Minggu, DEC-038).
 */
export function buildWeekScheduleSlots(input: {
  schedules: RecurrenceScheduleInput[];
  clientGroups: TimelineGroup[];
  globalDefaultPlaylistId: string | null;
  weekDateStr: string;
}): WeekTimelineResult {
  const weekStart = getMondayOfWibWeek(input.weekDateStr);
  const weekEnd = addDaysToDateStr(weekStart, 6);
  const clientGroupIds = input.clientGroups.map((g) => g.id);
  const fallback = resolveDefaultWithGroup(input.clientGroups, input.globalDefaultPlaylistId);

  const days: WeekDayTimeline[] = [];

  for (let dIdx = 0; dIdx < 7; dIdx++) {
    const dateStr = addDaysToDateStr(weekStart, dIdx);
    const isoDay = dIdx + 1;
    const dayStartUtc = wibDateMinutesToUtc(dateStr, 0);
    const dayEndUtc = wibDateMinutesToUtc(dateStr, 1440);
    const dayStartMs = dayStartUtc.getTime();
    const dayEndMs = dayEndUtc.getTime();

    const expanded = expandSchedulesToWindow(input.schedules, dayStartUtc, dayEndUtc).filter((occ) =>
      isScheduleApplicable(occ, clientGroupIds)
    );

    const boundaries = new Set<number>([dayStartMs, dayEndMs]);
    for (const occ of expanded) {
      const sMs = new Date(occ.startAt).getTime();
      if (sMs > dayStartMs && sMs < dayEndMs) boundaries.add(sMs);
      if (occ.endAt) {
        const eMs = new Date(occ.endAt).getTime();
        if (eMs > dayStartMs && eMs < dayEndMs) boundaries.add(eMs);
      }
    }

    const sortedPoints = Array.from(boundaries).sort((a, b) => a - b);
    const blocks: DayTimelineBlock[] = [];

    for (let i = 0; i < sortedPoints.length - 1; i++) {
      const segStart = sortedPoints[i];
      const segEnd = sortedPoints[i + 1];

      const active = expanded.filter((occ) => {
        const sMs = new Date(occ.startAt).getTime();
        if (segStart < sMs) return false;
        if (occ.endAt) {
          const eMs = new Date(occ.endAt).getTime();
          if (segStart >= eMs) return false;
        }
        return true;
      });

      if (active.length === 0) continue;

      active.sort(compareSchedules);
      const winner = active[0];
      const losers = active.slice(1);

      const startMinute = Math.max(0, Math.round((segStart - dayStartMs) / 60000));
      const endMinute = Math.min(1440, Math.round((segEnd - dayStartMs) / 60000));

      const winnerSummary: SimulationWinnerSchedule = {
        schedule_id: winner.id,
        name: winner.name,
        schedule_type: winner.scheduleType,
        playlist_id: winner.playlistId,
        priority: winner.priority,
        target_all: winner.targetAll,
        start_at: String(winner.startAt),
        end_at: winner.endAt ? String(winner.endAt) : null,
      };

      const overriddenSummary: OverriddenScheduleEntry[] = losers.map((l) => ({
        schedule_id: l.id,
        name: l.name,
        schedule_type: l.scheduleType,
        playlist_id: l.playlistId,
        priority: l.priority,
        target_all: l.targetAll,
        start_at: String(l.startAt),
        end_at: l.endAt ? String(l.endAt) : null,
        reason: explainLossReason(winner, l),
      }));

      const prev = blocks[blocks.length - 1];
      const prevOverriddenKey = prev?.overridden.map((o) => o.schedule_id).join(",") ?? "";
      const currOverriddenKey = overriddenSummary.map((o) => o.schedule_id).join(",");

      if (
        prev &&
        prev.end_minute === startMinute &&
        prev.winner.schedule_id === winnerSummary.schedule_id &&
        prevOverriddenKey === currOverriddenKey
      ) {
        prev.to = new Date(segEnd).toISOString();
        prev.end_minute = endMinute;
      } else {
        blocks.push({
          date: dateStr,
          iso_day: isoDay,
          from: new Date(segStart).toISOString(),
          to: new Date(segEnd).toISOString(),
          start_minute: startMinute,
          end_minute: endMinute,
          winner: winnerSummary,
          overridden: overriddenSummary,
        });
      }
    }

    days.push({
      date: dateStr,
      iso_day: isoDay,
      blocks,
    });
  }

  return {
    week_start: weekStart,
    week_end: weekEnd,
    fallback,
    days,
  };
}
