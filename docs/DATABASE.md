# DATABASE.md: Sinkro

## 1. ERD

```mermaid
erDiagram
    MEDIA {
        String id PK
        String title
        String type
        String filename
        String mime_type
        Int size_bytes
        String sha256
        String storage_path
        String bundle_path
        String text_content
        String created_by
        DateTime created_at
    }
    PLAYLIST {
        String id PK
        String name
        Int version
        Boolean is_default
        DateTime updated_at
    }
    PLAYLIST_ITEM {
        String id PK
        String playlist_id FK
        String media_id FK
        Int position
        Int duration_sec
    }
    SCHEDULE {
        String id PK
        String name
        String playlist_id FK
        String schedule_type
        DateTime start_at
        DateTime end_at
        Int[] days_of_week
        String daily_start_time
        String daily_end_time
        Date valid_from
        Date valid_until
        Int priority
        Boolean is_active
        Boolean target_all
        String created_by
        DateTime created_at
    }
    CLIENT_GROUP {
        String id PK
        String name UK
        Int priority
        String default_playlist_id FK
        DateTime created_at
    }
    CLIENT_GROUP_MEMBER {
        String client_id PK,FK
        String group_id PK,FK
    }
    SCHEDULE_TARGET {
        String schedule_id PK,FK
        String group_id PK,FK
    }
    CLIENT {
        String id PK
        String device_fingerprint UK
        String device_name
        String app_version
        String pairing_code UK
        String status
        String token_hash UK
        DateTime pairing_expires_at
        DateTime approved_at
        String approved_by
        DateTime last_seen_at
        DateTime last_sync_at
        String last_manifest_hash
    }
    AUDIT_LOG {
        String id PK
        String actor_type
        String actor_id
        String action
        String target_type
        String target_id
        Json detail
        DateTime created_at
    }
    PLAYLIST ||--o{ PLAYLIST_ITEM : "berisi"
    MEDIA ||--o{ PLAYLIST_ITEM : "dipakai"
    PLAYLIST ||--o{ SCHEDULE : "dijadwalkan"
    PLAYLIST ||--o{ CLIENT_GROUP : "default grup"
    CLIENT ||--o{ CLIENT_GROUP_MEMBER : "anggota"
    CLIENT_GROUP ||--o{ CLIENT_GROUP_MEMBER : "memuat"
    SCHEDULE ||--o{ SCHEDULE_TARGET : "menarget"
    CLIENT_GROUP ||--o{ SCHEDULE_TARGET : "ditarget"
```

## 2. Definisi Tabel

### 2.1 MEDIA
Menyimpan metadata semua aset (DEC-002: `VIDEO`, `IMAGE`, `TEXT`, `HTML`). Berkas fisik di local filesystem (`storage_path`); `bundle_path` untuk hasil ekstrak zip HTML; `sha256` dipakai client untuk mendeteksi perubahan (DEC-001, DEC-012).

| Kolom | Tipe | Constraint | Keterangan |
|:---|:---|:---|:---|
| id | uuid | PK | Identifier unik media |
| title | text | NOT NULL | Judul tampilan media |
| type | enum MediaType | NOT NULL | `VIDEO`/`IMAGE`/`TEXT`/`HTML` |
| filename | text | NOT NULL | Nama berkas asli |
| mime_type | text | NOT NULL | MIME type hasil validasi magic bytes |
| size_bytes | int | NOT NULL | Ukuran berkas dalam bytes |
| sha256 | text | UNIQUE, NOT NULL | Hash kunci diff sync & dedup |
| storage_path | text | NOT NULL | Path penyimpanan lokal di server |
| bundle_path | text | NULL | Path direktori hasil ekstrak HTML |
| text_content | text | NULL | Teks judul + isi untuk tipe `TEXT` |
| created_by | text | NOT NULL | Clerk User ID pembuat |
| created_at | timestamptz | NOT NULL, default now | Waktu unggah |

Index: `idx_media_type (type)`, `idx_media_created (created_at desc)`.

### 2.2 PLAYLIST & PLAYLIST_ITEM
`PLAYLIST.version` dinaikkan setiap item berubah; dipakai membentuk `manifest_hash` (DEC-016). `PLAYLIST.is_default` bernilai true untuk playlist fallback saat tidak ada jadwal aktif (maksimal satu default). `PLAYLIST_ITEM.position` unik per playlist.

| Kolom | Tipe | Constraint | Keterangan |
|:---|:---|:---|:---|
| id | uuid | PK | Identifier unik playlist |
| name | text | NOT NULL | Nama playlist |
| version | int | NOT NULL, default 1 | Versi konten playlist |
| is_default | boolean | NOT NULL, default false | Penanda playlist default/fallback |
| updated_at | timestamptz | NOT NULL | Waktu pembaruan terakhir |

`PLAYLIST_ITEM`: `id` PK, `playlist_id` FK->PLAYLIST (onDelete Cascade), `media_id` FK->MEDIA (onDelete Restrict), `position` int, `duration_sec` int. Unique: `(playlist_id, position)`.

### 2.3 SCHEDULE & SCHEDULE_TARGET
Penjadwalan tayang sekali-jalan (`ONCE`) dan berulang mingguan (`WEEKLY`, DEC-003, DEC-015, DEC-021, DEC-022, DEC-024, DEC-035..037). Untuk `ONCE`, `start_at` wajib terisi dan `end_at` opsional. Untuk `WEEKLY`, `days_of_week` (`1=Senin .. 7=Minggu`), `daily_start_time` (`00:00..23:59` WIB), dan `daily_end_time` (`00:01..24:00` WIB, wajib `> daily_start_time`) wajib terisi, dengan `valid_from` / `valid_until` opsional.

| Kolom | Tipe | Constraint | Keterangan |
|:---|:---|:---|:---|
| id | uuid | PK | Identifier unik jadwal |
| name | text | NOT NULL | Label nama jadwal |
| playlist_id | uuid | FK->PLAYLIST | Playlist yang ditayangkan |
| schedule_type | enum ScheduleType | NOT NULL, default ONCE | `ONCE` atau `WEEKLY` |
| start_at | timestamptz | NULL | Waktu mulai tayang UTC (wajib jika `ONCE`) |
| end_at | timestamptz | NULL | Waktu selesai tayang UTC (opsional untuk `ONCE`) |
| days_of_week | int[] | NOT NULL, default '{}' | Daftar hari ISO `1..7` (untuk `WEEKLY`) |
| daily_start_time | varchar(5) | NULL | Jam mulai harian WIB `HH:mm` (untuk `WEEKLY`) |
| daily_end_time | varchar(5) | NULL | Jam selesai harian WIB `HH:mm` s/d `24:00` (untuk `WEEKLY`) |
| valid_from | date | NULL | Tanggal mulai berlaku kalender WIB inklusif |
| valid_until | date | NULL | Tanggal akhir berlaku kalender WIB inklusif |
| priority | int | NOT NULL, default 0 | Bobot prioritas jadwal |
| is_active | boolean | NOT NULL, default true | Status aktif/nonaktif |
| target_all | boolean | NOT NULL, default true | `true` = Semua TV, `false` = Grup tertentu |
| created_by | text | NULL | Clerk User ID pembuat |
| created_at | timestamptz | NOT NULL, default now | Waktu dibuat |

Index: `idx_schedule_window (is_active, schedule_type, start_at, end_at)`.
`SCHEDULE_TARGET`: composite PK `(schedule_id, group_id)`, FK ke `SCHEDULE` dan `CLIENT_GROUP` (`onDelete: Cascade`), index `(group_id)`.

### 2.4 CLIENT
Pairing via kode 6 digit (DEC-004, DEC-009, DEC-011). `status`: `PENDING` -> `APPROVED` -> `REVOKED`. `token_hash` diisi saat disetujui; `pairing_expires_at` berlaku 10 menit. `last_seen_at` digunakan untuk menghitung ambang ONLINE/OFFLINE (180 detik, DEC-010).

| Kolom | Tipe | Constraint | Keterangan |
|:---|:---|:---|:---|
| id | uuid | PK | Identifier unik client TV |
| device_fingerprint | text | UNIQUE, NOT NULL | Fingerprint perangkat |
| device_name | text | NULL | Nama/lokasi TV (diisi saat registrasi/approve) |
| app_version | text | NULL | Versi aplikasi player |
| pairing_code | char(6) | UNIQUE, NULL | Kode 6 digit (hanya saat PENDING) |
| status | enum ClientStatus | NOT NULL, default PENDING | `PENDING`, `APPROVED`, `REVOKED` |
| token_hash | text | UNIQUE, NULL | SHA-256 dari device token |
| pairing_expires_at | timestamptz | NULL | Batas waktu berlaku kode pairing (10 menit) |
| approved_at | timestamptz | NULL | Waktu admin menyetujui pairing |
| approved_by | text | NULL | Clerk User ID admin yang menyetujui |
| last_seen_at | timestamptz | NULL | Timestamp heartbeat/request terakhir |
| last_sync_at | timestamptz | NULL | Waktu sukses sinkronisasi terakhir |
| last_manifest_hash | text | NULL | Hash manifest yang saat ini diputar TV |

Index: `idx_client_status (status)`, `idx_client_last_seen (last_seen_at)`.

### 2.5 AUDIT_LOG
Mencatat aksi kritikal sistem, operasional admin/operator, dan kegagalan sync client (DEC-018, FR-10). Data disimpan selama 180 hari.

| Kolom | Tipe | Constraint | Keterangan |
|:---|:---|:---|:---|
| id | uuid | PK | Identifier unik log |
| actor_type | enum ActorType | NOT NULL | `USER`, `CLIENT`, `SYSTEM` |
| actor_id | text | NULL | ID aktor (Clerk User ID / Client ID) |
| action | text | NOT NULL | Nama aksi (mis. `MEDIA_UPLOAD`, `SYNC_FAILED`) |
| target_type | text | NULL | Tipe entitas sasaran (`MEDIA`, `SCHEDULE`, dll) |
| target_id | text | NULL | ID entitas sasaran |
| detail | jsonb | NOT NULL, default '{}' | Informasi terstruktur tambahan |
| created_at | timestamptz | NOT NULL, default now | Waktu kejadian |

Index: `idx_audit_created (created_at desc)`, `idx_audit_action (action)`.

### 2.6 CLIENT_GROUP & CLIENT_GROUP_MEMBER (Rilis 2.0)
Pengelompokan perangkat TV secara many-to-many untuk penargetan jadwal dan playlist default per lokasi/fungsi (DEC-021, DEC-023).

| Kolom | Tipe | Constraint | Keterangan |
|:---|:---|:---|:---|
| id | uuid | PK | Identifier unik grup |
| name | text | UNIQUE, NOT NULL | Nama grup lokasi/fungsi |
| priority | int | NOT NULL, default 0 | Bobot pemilihan default playlist grup saat TV masuk beberapa grup |
| default_playlist_id | uuid | FK->PLAYLIST, NULL | Playlist fallback grup (`onDelete: SetNull`) |
| created_at | timestamptz | NOT NULL, default now | Waktu grup dibuat |

`CLIENT_GROUP_MEMBER`: composite PK `(client_id, group_id)`, FK ke `CLIENT` dan `CLIENT_GROUP` (`onDelete: Cascade`), index `(group_id)`.

---

## 3. Prisma Schema

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

enum MediaType {
  VIDEO
  IMAGE
  TEXT
  HTML
}

enum ClientStatus {
  PENDING
  APPROVED
  REVOKED
}

enum ActorType {
  USER
  CLIENT
  SYSTEM
}

model Media {
  id          String         @id @default(uuid()) @db.Uuid
  title       String
  type        MediaType
  filename    String
  mimeType    String         @map("mime_type")
  sizeBytes   Int            @map("size_bytes")
  durationSec Int?           @map("duration_sec")
  sha256      String         @unique
  storagePath String         @map("storage_path")
  bundlePath  String?        @map("bundle_path")
  textContent String?        @map("text_content")
  createdBy   String         @map("created_by")
  createdAt   DateTime       @default(now()) @map("created_at") @db.Timestamptz
  items       PlaylistItem[]

  @@index([type])
  @@index([createdAt(sort: Desc)])
  @@map("media")
}

model Playlist {
  id            String         @id @default(uuid()) @db.Uuid
  name          String
  version       Int            @default(1)
  isDefault     Boolean        @default(false) @map("is_default")
  updatedAt     DateTime       @updatedAt @map("updated_at") @db.Timestamptz
  items         PlaylistItem[]
  schedules     Schedule[]
  groupDefaults ClientGroup[]  @relation("GroupDefault")

  @@map("playlist")
}

model PlaylistItem {
  id          String   @id @default(uuid()) @db.Uuid
  playlistId  String   @map("playlist_id") @db.Uuid
  mediaId     String   @map("media_id") @db.Uuid
  position    Int
  durationSec Int      @map("duration_sec")
  playlist    Playlist @relation(fields: [playlistId], references: [id], onDelete: Cascade)
  media       Media    @relation(fields: [mediaId], references: [id], onDelete: Restrict)

  @@unique([playlistId, position])
  @@map("playlist_item")
}

enum ScheduleType {
  ONCE
  WEEKLY
}

model Schedule {
  id             String           @id @default(uuid()) @db.Uuid
  name           String
  playlistId     String           @map("playlist_id") @db.Uuid
  scheduleType   ScheduleType     @default(ONCE) @map("schedule_type")
  startAt        DateTime?        @map("start_at") @db.Timestamptz
  endAt          DateTime?        @map("end_at") @db.Timestamptz
  daysOfWeek     Int[]            @default([]) @map("days_of_week")
  dailyStartTime String?          @map("daily_start_time") @db.VarChar(5)
  dailyEndTime   String?          @map("daily_end_time") @db.VarChar(5)
  validFrom      DateTime?        @map("valid_from") @db.Date
  validUntil     DateTime?        @map("valid_until") @db.Date
  priority       Int              @default(0)
  isActive       Boolean          @default(true) @map("is_active")
  targetAll      Boolean          @default(true) @map("target_all")
  createdBy      String?          @map("created_by")
  createdAt      DateTime         @default(now()) @map("created_at") @db.Timestamptz
  playlist       Playlist         @relation(fields: [playlistId], references: [id], onDelete: Cascade)
  targets        ScheduleTarget[]

  @@index([isActive, scheduleType, startAt, endAt])
  @@map("schedule")
}

model ClientGroup {
  id                String              @id @default(uuid()) @db.Uuid
  name              String              @unique
  priority          Int                 @default(0)
  defaultPlaylistId String?             @map("default_playlist_id") @db.Uuid
  createdAt         DateTime            @default(now()) @map("created_at") @db.Timestamptz
  defaultPlaylist   Playlist?           @relation("GroupDefault", fields: [defaultPlaylistId], references: [id], onDelete: SetNull)
  members           ClientGroupMember[]
  scheduleTargets   ScheduleTarget[]

  @@map("client_group")
}

model ClientGroupMember {
  clientId String      @map("client_id") @db.Uuid
  groupId  String      @map("group_id") @db.Uuid
  client   Client      @relation(fields: [clientId], references: [id], onDelete: Cascade)
  group    ClientGroup @relation(fields: [groupId], references: [id], onDelete: Cascade)

  @@id([clientId, groupId])
  @@index([groupId])
  @@map("client_group_member")
}

model ScheduleTarget {
  scheduleId String      @map("schedule_id") @db.Uuid
  groupId    String      @map("group_id") @db.Uuid
  schedule   Schedule    @relation(fields: [scheduleId], references: [id], onDelete: Cascade)
  group      ClientGroup @relation(fields: [groupId], references: [id], onDelete: Cascade)

  @@id([scheduleId, groupId])
  @@index([groupId])
  @@map("schedule_target")
}

model Client {
  id                String              @id @default(uuid()) @db.Uuid
  deviceFingerprint String              @unique @map("device_fingerprint")
  deviceName        String?             @map("device_name")
  appVersion        String?             @map("app_version")
  pairingCode       String?             @unique @map("pairing_code") @db.Char(6)
  status            ClientStatus        @default(PENDING)
  tokenHash         String?             @unique @map("token_hash")
  pairingExpiresAt  DateTime?           @map("pairing_expires_at") @db.Timestamptz
  approvedAt        DateTime?           @map("approved_at") @db.Timestamptz
  approvedBy        String?             @map("approved_by")
  lastSeenAt        DateTime?           @map("last_seen_at") @db.Timestamptz
  lastSyncAt        DateTime?           @map("last_sync_at") @db.Timestamptz
  lastManifestHash  String?             @map("last_manifest_hash")
  groups            ClientGroupMember[]

  @@index([status])
  @@index([lastSeenAt])
  @@map("client")
}

model AuditLog {
  id         String    @id @default(uuid()) @db.Uuid
  actorType  ActorType @map("actor_type")
  actorId    String?   @map("actor_id")
  action     String
  targetType String?   @map("target_type")
  targetId   String?   @map("target_id")
  detail     Json      @default("{}")
  createdAt  DateTime  @default(now()) @map("created_at") @db.Timestamptz

  @@index([createdAt(sort: Desc)])
  @@index([action])
  @@map("audit_log")
}
```
