import { z } from "zod";
import { parseTimeHmToMinutes } from "./recurrence.js";

export const MediaTypeEnum = {
  VIDEO: "VIDEO",
  IMAGE: "IMAGE",
  TEXT: "TEXT",
  HTML: "HTML",
} as const;
export type MediaType = (typeof MediaTypeEnum)[keyof typeof MediaTypeEnum];

export const ClientStatusEnum = {
  PENDING: "PENDING",
  APPROVED: "APPROVED",
  REVOKED: "REVOKED",
} as const;
export type ClientStatus = (typeof ClientStatusEnum)[keyof typeof ClientStatusEnum];

export const ActorTypeEnum = {
  USER: "USER",
  CLIENT: "CLIENT",
  SYSTEM: "SYSTEM",
} as const;
export type ActorType = (typeof ActorTypeEnum)[keyof typeof ActorTypeEnum];

export const ScheduleTypeEnum = {
  ONCE: "ONCE",
  WEEKLY: "WEEKLY",
} as const;

// Constraints and Defaults (DEC-010, DEC-011, DEC-012, DEC-013, DEC-018)
export const SYSTEM_LIMITS = {
  MAX_VIDEO_BYTES: 500 * 1024 * 1024, // 500 MB
  MAX_IMAGE_BYTES: 20 * 1024 * 1024,  // 20 MB
  MAX_HTML_ZIP_BYTES: 50 * 1024 * 1024, // 50 MB
  MAX_TEXT_BYTES: 64 * 1024,          // 64 KB
  POLL_INTERVAL_SECONDS: 60,
  MANIFEST_WINDOW_HOURS: 48,
  OFFLINE_THRESHOLD_SECONDS: 180,     // 3x interval
  PAIRING_EXPIRY_MINUTES: 10,
  AUDIT_LOG_RETENTION_DAYS: 180,
  MAX_FAILED_PAIRING_ATTEMPTS: 5,
  PAIRING_LOCKOUT_MINUTES: 15,
} as const;

// Schemas
export const ClientRegisterInputSchema = z.object({
  device_fingerprint: z.string().min(1, "Device fingerprint wajib diisi"),
  device_name: z.string().optional(),
  app_version: z.string().optional(),
});
export type ClientRegisterInput = z.infer<typeof ClientRegisterInputSchema>;

export const AdminPairInputSchema = z.object({
  pairing_code: z
    .string()
    .length(6, "Kode pairing harus terdiri dari 6 digit angka")
    .regex(/^\d{6}$/, "Kode pairing harus berupa angka"),
  device_name: z.string().optional(),
});
export type AdminPairInput = z.infer<typeof AdminPairInputSchema>;

export const AdminCreateTextMediaSchema = z.object({
  title: z.string().min(1, "Judul media wajib diisi").max(200, "Judul terlalu panjang"),
  content: z
    .string()
    .min(1, "Konten teks wajib diisi")
    .max(SYSTEM_LIMITS.MAX_TEXT_BYTES, "Konten teks melebihi batas 64 KB"),
});
export type AdminCreateTextMediaInput = z.infer<typeof AdminCreateTextMediaSchema>;

export const PlaylistItemInputSchema = z.object({
  media_id: z.string().uuid("Media ID harus berformat UUID"),
  position: z.number().int().min(1, "Posisi minimal bernilai 1"),
  duration_sec: z.number().int().min(1, "Durasi tayang minimal 1 detik"),
});
export type PlaylistItemInput = z.infer<typeof PlaylistItemInputSchema>;

export const UpdatePlaylistItemsSchema = z.object({
  items: z.array(PlaylistItemInputSchema),
});
export type UpdatePlaylistItemsInput = z.infer<typeof UpdatePlaylistItemsSchema>;

export const CreatePlaylistSchema = z.object({
  name: z.string().min(1, "Nama playlist wajib diisi").max(100, "Nama playlist maksimal 100 karakter"),
  is_default: z.boolean().optional(),
});
export type CreatePlaylistInput = z.infer<typeof CreatePlaylistSchema>;

export const CreateGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama grup wajib diisi")
    .max(100, "Nama grup maksimal 100 karakter"),
  priority: z.number().int().default(0),
  default_playlist_id: z
    .string()
    .uuid("Default playlist ID harus berformat UUID")
    .nullable()
    .optional(),
});
export type CreateGroupInput = z.infer<typeof CreateGroupSchema>;

export const UpdateGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama grup wajib diisi")
    .max(100, "Nama grup maksimal 100 karakter")
    .optional(),
  priority: z.number().int().optional(),
  default_playlist_id: z
    .string()
    .uuid("Default playlist ID harus berformat UUID")
    .nullable()
    .optional(),
});
export type UpdateGroupInput = z.infer<typeof UpdateGroupSchema>;

export const UpdateGroupMembersSchema = z.object({
  client_ids: z.array(z.string().uuid("Client ID harus berformat UUID")),
});
export type UpdateGroupMembersInput = z.infer<typeof UpdateGroupMembersSchema>;

const DateOnlyRegex = /^\d{4}-\d{2}-\d{2}$/;

function validateSchedulePayload(
  data: {
    schedule_type: "ONCE" | "WEEKLY";
    start_at?: string | null;
    end_at?: string | null;
    days_of_week?: number[];
    daily_start_time?: string | null;
    daily_end_time?: string | null;
    valid_from?: string | null;
    valid_until?: string | null;
    target_all: boolean;
    group_ids: string[];
  },
  ctx: z.RefinementCtx
): void {
  if (!data.target_all && data.group_ids.length < 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Pilih minimal satu grup TV apabila jadwal tidak ditargetkan ke Semua TV",
      path: ["group_ids"],
    });
  }

  if (data.schedule_type === "ONCE") {
    if (!data.start_at) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Waktu mulai (start_at) wajib diisi untuk jadwal sekali-jalan",
        path: ["start_at"],
      });
      return;
    }
    if (data.end_at && new Date(data.end_at) <= new Date(data.start_at)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Waktu selesai (end_at) harus lebih akhir dari waktu mulai (start_at)",
        path: ["end_at"],
      });
    }
    return;
  }

  // WEEKLY
  const days = data.days_of_week ?? [];
  if (days.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Pilih minimal satu hari tayang (Senin s/d Minggu) untuk jadwal berulang",
      path: ["days_of_week"],
    });
  }

  const startMin = parseTimeHmToMinutes(data.daily_start_time, false);
  if (startMin === null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Jam mulai harian wajib berformat HH:mm (00:00 s/d 23:59)",
      path: ["daily_start_time"],
    });
  }

  const endMin = parseTimeHmToMinutes(data.daily_end_time, true);
  if (endMin === null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Jam selesai harian wajib berformat HH:mm (00:01 s/d 24:00)",
      path: ["daily_end_time"],
    });
  }

  if (startMin !== null && endMin !== null && endMin <= startMin) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        "Jam selesai harian harus lebih akhir dari jam mulai pada hari WIB yang sama (jadwal lintas tengah malam dibagi menjadi dua slot)",
      path: ["daily_end_time"],
    });
  }

  if (data.valid_from && data.valid_until && data.valid_until < data.valid_from) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Tanggal akhir berlaku (valid_until) tidak boleh lebih awal dari valid_from",
      path: ["valid_until"],
    });
  }
}

export const CreateScheduleSchema = z
  .object({
    name: z.string().trim().min(1, "Nama jadwal wajib diisi").max(100),
    playlist_id: z.string().uuid("Playlist ID harus berformat UUID"),
    schedule_type: z.enum(["ONCE", "WEEKLY"]).default("ONCE"),
    start_at: z.string().datetime({ message: "Format waktu start_at harus ISO 8601 UTC" }).nullable().optional(),
    end_at: z.string().datetime({ message: "Format waktu end_at harus ISO 8601 UTC" }).nullable().optional(),
    days_of_week: z
      .array(z.number().int().min(1, "Hari minimal 1 (Senin)").max(7, "Hari maksimal 7 (Minggu)"))
      .default([]),
    daily_start_time: z.string().nullable().optional(),
    daily_end_time: z.string().nullable().optional(),
    valid_from: z
      .string()
      .regex(DateOnlyRegex, "Format tanggal valid_from harus YYYY-MM-DD")
      .nullable()
      .optional(),
    valid_until: z
      .string()
      .regex(DateOnlyRegex, "Format tanggal valid_until harus YYYY-MM-DD")
      .nullable()
      .optional(),
    priority: z.number().int().default(0),
    is_active: z.boolean().default(true),
    target_all: z.boolean().default(true),
    group_ids: z.array(z.string().uuid("Group ID harus berformat UUID")).default([]),
  })
  .superRefine(validateSchedulePayload);
export type CreateScheduleInput = z.infer<typeof CreateScheduleSchema>;

export const UpdateScheduleSchema = z.object({
  name: z.string().trim().min(1, "Nama jadwal wajib diisi").max(100).optional(),
  playlist_id: z.string().uuid("Playlist ID harus berformat UUID").optional(),
  schedule_type: z.enum(["ONCE", "WEEKLY"]).optional(),
  start_at: z.string().datetime({ message: "Format waktu start_at harus ISO 8601 UTC" }).nullable().optional(),
  end_at: z.string().datetime({ message: "Format waktu end_at harus ISO 8601 UTC" }).nullable().optional(),
  days_of_week: z
    .array(z.number().int().min(1, "Hari minimal 1 (Senin)").max(7, "Hari maksimal 7 (Minggu)"))
    .optional(),
  daily_start_time: z.string().nullable().optional(),
  daily_end_time: z.string().nullable().optional(),
  valid_from: z
    .string()
    .regex(DateOnlyRegex, "Format tanggal valid_from harus YYYY-MM-DD")
    .nullable()
    .optional(),
  valid_until: z
    .string()
    .regex(DateOnlyRegex, "Format tanggal valid_until harus YYYY-MM-DD")
    .nullable()
    .optional(),
  priority: z.number().int().optional(),
  is_active: z.boolean().optional(),
  target_all: z.boolean().optional(),
  group_ids: z.array(z.string().uuid("Group ID harus berformat UUID")).optional(),
});
export type UpdateScheduleInput = z.infer<typeof UpdateScheduleSchema>;

export { validateSchedulePayload };
