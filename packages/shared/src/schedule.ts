import { compareSchedules } from "./timeline.js";
import {
  addDaysToDateStr,
  getIsoDayFromDateStr,
  getWibParts,
  normalizeDateOnlyStr,
  parseTimeHmToMinutes,
  wibDateMinutesToUtc,
  type ScheduleType,
} from "./recurrence.js";

export interface ScheduleEntity {
  id: string;
  name: string;
  playlistId: string;
  scheduleType?: ScheduleType;
  startAt: Date | string;
  endAt?: Date | string | null;
  daysOfWeek?: number[];
  dailyStartTime?: string | null;
  dailyEndTime?: string | null;
  validFrom?: Date | string | null;
  validUntil?: Date | string | null;
  priority: number;
  isActive: boolean;
  targetAll?: boolean;
  createdAt: Date | string;
}

export interface ScheduleStatusSubject {
  scheduleType?: ScheduleType;
  startAt?: Date | string | null;
  endAt?: Date | string | null;
  daysOfWeek?: number[];
  dailyStartTime?: string | null;
  dailyEndTime?: string | null;
  validFrom?: Date | string | null;
  validUntil?: Date | string | null;
  isActive: boolean;
}

export const DAY_NAMES_SHORT_ID: Record<number, string> = {
  1: "Sen",
  2: "Sel",
  3: "Rab",
  4: "Kam",
  5: "Jum",
  6: "Sab",
  7: "Min",
};

/**
 * Format ringkas daftar hari ISO (1..7) untuk tabel dan kartu jadwal.
 */
export function formatDaysOfWeekLabel(days: number[]): string {
  const unique = Array.from(new Set(days))
    .filter((d) => d >= 1 && d <= 7)
    .sort((a, b) => a - b);

  if (unique.length === 0) return "-";
  if (unique.length === 7) return "Setiap Hari";
  if (unique.join(",") === "1,2,3,4,5") return "Sen-Jum (Hari Kerja)";
  if (unique.join(",") === "6,7") return "Sab-Min (Akhir Pekan)";
  return unique.map((d) => DAY_NAMES_SHORT_ID[d]).join(", ");
}

/**
 * Menentukan jadwal yang aktif pada waktu tertentu berdasarkan aturan deterministik DEC-015 & DEC-022.
 */
export function resolveActiveSchedule<T extends ScheduleEntity>(
  schedules: T[],
  now: Date = new Date()
): T | null {
  const currentTime = now.getTime();

  const activeCandidates = schedules.filter((s) => {
    if (!s.isActive || !s.startAt) return false;

    const startTime = new Date(s.startAt).getTime();
    if (currentTime < startTime) return false;

    if (s.endAt) {
      const endTime = new Date(s.endAt).getTime();
      if (currentTime >= endTime) return false;
    }

    return true;
  });

  if (activeCandidates.length === 0) {
    return null;
  }

  activeCandidates.sort(compareSchedules);

  return activeCandidates[0];
}

/**
 * Menghitung status penayangan jadwal ONCE maupun WEEKLY untuk antarmuka dashboard (DEC-035, 2.1-09).
 */
export function getScheduleStatusLabel(
  schedule: ScheduleStatusSubject,
  now: Date = new Date()
): "Sedang Tayang" | "Terjadwal" | "Selesai" | "Nonaktif" {
  if (!schedule.isActive) {
    return "Nonaktif";
  }

  const type = schedule.scheduleType ?? "ONCE";

  if (type === "ONCE") {
    if (!schedule.startAt) return "Nonaktif";
    const currentTime = now.getTime();
    const startTime = new Date(schedule.startAt).getTime();

    if (currentTime < startTime) {
      return "Terjadwal";
    }

    if (schedule.endAt) {
      const endTime = new Date(schedule.endAt).getTime();
      if (currentTime >= endTime) {
        return "Selesai";
      }
    }

    return "Sedang Tayang";
  }

  // WEEKLY
  const days = schedule.daysOfWeek ?? [];
  const startMin = parseTimeHmToMinutes(schedule.dailyStartTime, false);
  const endMin = parseTimeHmToMinutes(schedule.dailyEndTime, true);
  if (days.length === 0 || startMin === null || endMin === null || endMin <= startMin) {
    return "Selesai";
  }

  const validFromStr = normalizeDateOnlyStr(schedule.validFrom);
  const validUntilStr = normalizeDateOnlyStr(schedule.validUntil);
  if (validFromStr && validUntilStr && validUntilStr < validFromStr) {
    return "Selesai";
  }

  const nowMs = now.getTime();
  const { dateStr: todayStr, isoDay: todayIsoDay } = getWibParts(now);
  const daySet = new Set(days);

  // 1. Cek apakah sedang tayang pada hari WIB ini
  const withinTodayValidity =
    (!validFromStr || todayStr >= validFromStr) &&
    (!validUntilStr || todayStr <= validUntilStr);

  if (withinTodayValidity && daySet.has(todayIsoDay)) {
    const todayStartMs = wibDateMinutesToUtc(todayStr, startMin).getTime();
    const todayEndMs = wibDateMinutesToUtc(todayStr, endMin).getTime();
    if (nowMs >= todayStartMs && nowMs < todayEndMs) {
      return "Sedang Tayang";
    }
  }

  // 2. Cek apakah masih punya kemunculan di masa depan (maksimal 8 hari dari max(today, validFrom))
  if (!validUntilStr) {
    return "Terjadwal";
  }

  if (todayStr > validUntilStr) {
    return "Selesai";
  }

  const searchStartStr = validFromStr && validFromStr > todayStr ? validFromStr : todayStr;
  let probeDate = searchStartStr;

  for (let i = 0; i < 8; i++) {
    if (probeDate > validUntilStr) break;
    const probeIsoDay = getIsoDayFromDateStr(probeDate);
    if (daySet.has(probeIsoDay)) {
      const occEndMs = wibDateMinutesToUtc(probeDate, endMin).getTime();
      if (occEndMs > nowMs) {
        return "Terjadwal";
      }
    }
    probeDate = addDaysToDateStr(probeDate, 1);
  }

  return "Selesai";
}

/**
 * Format timestamp ISO ke waktu WIB (Asia/Jakarta) yang rapi untuk antarmuka pengguna.
 */
export function formatWibTime(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "-";
  return (
    d.toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }) + " WIB"
  );
}
