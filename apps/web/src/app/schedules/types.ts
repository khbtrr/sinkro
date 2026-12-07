export type ScheduleType = "ONCE" | "WEEKLY";

export interface ScheduleTargetGroup {
  id: string;
  name: string;
}

export interface ScheduleItem {
  id: string;
  name: string;
  playlist_id: string;
  playlist_name: string;
  schedule_type: ScheduleType;
  start_at: string | null;
  end_at: string | null;
  days_of_week: number[];
  daily_start_time: string | null;
  daily_end_time: string | null;
  valid_from: string | null;
  valid_until: string | null;
  priority: number;
  is_active: boolean;
  target_all: boolean;
  targets: ScheduleTargetGroup[];
  status_label: "Sedang Tayang" | "Terjadwal" | "Selesai" | "Nonaktif";
  created_at: string;
}

export interface PlaylistOption {
  id: string;
  name: string;
}

export interface GroupOption {
  id: string;
  name: string;
  member_count: number;
}

export interface ClientOption {
  id: string;
  device_name: string | null;
  status: "PENDING" | "APPROVED" | "REVOKED";
  connection_status: "ONLINE" | "OFFLINE";
}

export interface PreviewScheduleSummary {
  schedule_id: string;
  name: string;
  schedule_type: ScheduleType;
  playlist_id: string;
  playlist_name: string;
  priority: number;
  target_all: boolean;
  start_at: string;
  end_at: string | null;
  reason?: string;
}

export interface PreviewResponseData {
  at: string;
  target: {
    type: "CLIENT" | "GROUP" | "GLOBAL";
    id: string | null;
    name: string;
    groups: Array<{ id: string; name: string }>;
  };
  source: "SCHEDULE" | "GROUP_DEFAULT" | "GLOBAL_DEFAULT" | "STANDBY";
  winning_group?: { id: string; name: string; priority: number } | null;
  winner_schedule: PreviewScheduleSummary | null;
  playlist: {
    id: string;
    name: string;
    version: number;
    items: Array<{
      media_id: string;
      title: string;
      type: string;
      position: number;
      duration_sec: number;
    }>;
  } | null;
  overridden_schedules: PreviewScheduleSummary[];
}

export interface DayTimelineBlock {
  date: string;
  iso_day: number;
  from: string;
  to: string;
  start_minute: number;
  end_minute: number;
  winner: PreviewScheduleSummary;
  overridden: PreviewScheduleSummary[];
}

export interface WeekTimelineResponseData {
  week_start: string;
  week_end: string;
  perspective: {
    type: "GLOBAL" | "GROUP";
    group_id: string | null;
    group_name: string;
  };
  fallback: {
    source: "SCHEDULE" | "GROUP_DEFAULT" | "GLOBAL_DEFAULT" | "STANDBY";
    playlist_id?: string;
    playlist_name?: string | null;
    winning_group?: { id: string; name: string; priority: number } | null;
  };
  days: Array<{
    date: string;
    iso_day: number;
    blocks: DayTimelineBlock[];
  }>;
}

const WIB_OFFSET_MS = 7 * 3600 * 1000;

/**
 * Mengonversi timestamp ISO UTC menjadi string "YYYY-MM-DDTHH:mm" dalam WIB untuk input datetime-local.
 */
export function isoUtcToWibDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const shifted = new Date(ms + WIB_OFFSET_MS);
  return shifted.toISOString().slice(0, 16);
}

/**
 * Mengonversi nilai input datetime-local (diasumsikan WIB) menjadi ISO UTC string.
 */
export function wibDatetimeLocalToIsoUtc(localVal: string): string {
  if (!localVal) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(localVal);
  if (!match) {
    return new Date(localVal).toISOString();
  }
  const [, y, m, d, hh, mm] = match;
  const utcMs =
    Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), 0, 0) - WIB_OFFSET_MS;
  return new Date(utcMs).toISOString();
}

export function minutesToHm(minutes: number): string {
  const clamped = Math.max(0, Math.min(1440, minutes));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function formatShortWibDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
  return dt.toLocaleDateString("id-ID", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
