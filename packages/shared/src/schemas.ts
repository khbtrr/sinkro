import { z } from "zod";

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

export const CreateScheduleSchema = z
  .object({
    name: z.string().min(1, "Nama jadwal wajib diisi").max(100),
    playlist_id: z.string().uuid("Playlist ID harus berformat UUID"),
    start_at: z.string().datetime({ message: "Format waktu start_at harus ISO 8601 UTC" }),
    end_at: z.string().datetime({ message: "Format waktu end_at harus ISO 8601 UTC" }).nullable().optional(),
    priority: z.number().int().default(0),
    is_active: z.boolean().default(true),
    target_all: z.boolean().default(true),
    group_ids: z.array(z.string().uuid("Group ID harus berformat UUID")).default([]),
  })
  .refine(
    (data) => {
      if (data.end_at) {
        return new Date(data.end_at) > new Date(data.start_at);
      }
      return true;
    },
    {
      message: "Waktu selesai (end_at) harus lebih akhir dari waktu mulai (start_at)",
      path: ["end_at"],
    }
  )
  .refine(
    (data) => data.target_all || data.group_ids.length >= 1,
    {
      message: "Pilih minimal satu grup TV apabila jadwal tidak ditargetkan ke Semua TV",
      path: ["group_ids"],
    }
  );
export type CreateScheduleInput = z.infer<typeof CreateScheduleSchema>;
