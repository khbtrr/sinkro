export interface ScheduleEntity {
  id: string;
  name: string;
  playlistId: string;
  startAt: Date | string;
  endAt?: Date | string | null;
  priority: number;
  isActive: boolean;
  createdAt: Date | string;
}

/**
 * Menentukan jadwal yang aktif pada waktu tertentu berdasarkan aturan deterministik DEC-015:
 * Kriteria aktif: is_active = true, start_at <= now, dan (end_at == null ATAU end_at > now).
 * Tie-break pemenang jika terjadi overlap:
 * 1. priority DESC (prioritas tertinggi)
 * 2. start_at DESC (jadwal yang mulai paling baru)
 * 3. created_at DESC (jadwal yang dibuat paling akhir)
 */
export function resolveActiveSchedule<T extends ScheduleEntity>(
  schedules: T[],
  now: Date = new Date()
): T | null {
  const currentTime = now.getTime();

  const activeCandidates = schedules.filter((s) => {
    if (!s.isActive) return false;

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

  activeCandidates.sort((a, b) => {
    // 1. Priority DESC
    if (b.priority !== a.priority) {
      return b.priority - a.priority;
    }

    // 2. start_at DESC
    const aStart = new Date(a.startAt).getTime();
    const bStart = new Date(b.startAt).getTime();
    if (bStart !== aStart) {
      return bStart - aStart;
    }

    // 3. created_at DESC
    const aCreated = new Date(a.createdAt).getTime();
    const bCreated = new Date(b.createdAt).getTime();
    return bCreated - aCreated;
  });

  return activeCandidates[0];
}

/**
 * Menghitung status penayangan jadwal untuk keperluan UI dashboard.
 */
export function getScheduleStatusLabel(
  schedule: ScheduleEntity,
  now: Date = new Date()
): "Sedang Tayang" | "Terjadwal" | "Selesai" | "Nonaktif" {
  if (!schedule.isActive) {
    return "Nonaktif";
  }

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
