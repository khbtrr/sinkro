# DATABASE.md: Sinkro

## 1. ERD

```mermaid
erDiagram
    MEDIA {
        String id PK
        String type
        String filename
        String mime_type
        Int size_bytes
        String sha256
        String storage_path
        String text_content
        DateTime created_at
    }
    PLAYLIST {
        String id PK
        String name
        Int version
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
        String playlist_id FK
        DateTime start_at
        DateTime end_at
        Int priority
        Boolean is_active
    }
    CLIENT {
        String id PK
        String device_name
        String pairing_code
        String status
        String token_hash
        DateTime pairing_expires_at
        DateTime last_sync_at
        String last_manifest_hash
    }
    PLAYLIST ||--o{ PLAYLIST_ITEM : "berisi"
    MEDIA ||--o{ PLAYLIST_ITEM : "dipakai"
    PLAYLIST ||--o{ SCHEDULE : "dijadwalkan"
```

## 2. Definisi Tabel

### 2.1 MEDIA
Menyimpan metadata semua aset (DEC-002: `VIDEO`, `IMAGE`, `TEXT`, `HTML`). Berkas fisik di local filesystem (`storage_path`); `sha256` dipakai client untuk mendeteksi perubahan (DEC-001).

| Kolom | Tipe | Constraint | Keterangan |
|:---|:---|:---|:---|
| id | uuid | PK | |
| type | enum MediaType | NOT NULL | `VIDEO`/`IMAGE`/`TEXT`/`HTML` |
| filename | text | NOT NULL | |
| mime_type | text | NOT NULL | validasi tipe |
| size_bytes | int | NOT NULL | |
| sha256 | text | UNIQUE, NOT NULL | kunci diff sync |
| storage_path | text | NOT NULL | path lokal |
| text_content | text | NULL | untuk `TEXT` |
| created_at | timestamptz | NOT NULL, default now | |

Index: `idx_media_type (type)`, `idx_media_created (created_at desc)`.

### 2.2 PLAYLIST & PLAYLIST_ITEM
`PLAYLIST.version` dinaikkan setiap item berubah; dipakai membentuk `manifest_hash`. `PLAYLIST_ITEM.position` unik per playlist.

| Kolom | Tipe | Constraint | Keterangan |
|:---|:---|:---|:---|
| id | uuid | PK | |
| name | text | NOT NULL | |
| version | int | NOT NULL, default 1 | |
| updated_at | timestamptz | NOT NULL | |

`PLAYLIST_ITEM`: `id` PK, `playlist_id` FK→PLAYLIST (onDelete Cascade), `media_id` FK→MEDIA (onDelete Restrict), `position` int, `duration_sec` int. Unique: `(playlist_id, position)`.

### 2.3 SCHEDULE
Penjadwalan tayang (DEC-003). `end_at` nullable = tayang sampai dihentikan. Prioritas lebih tinggi menang saat tumpang tindih (aturan resolusi: lihat FEATURES.md F2).

| Kolom | Tipe | Constraint | Keterangan |
|:---|:---|:---|:---|
| id | uuid | PK | |
| playlist_id | uuid | FK→PLAYLIST | |
| start_at | timestamptz | NOT NULL | |
| end_at | timestamptz | NULL | |
| priority | int | NOT NULL, default 0 | |
| is_active | boolean | NOT NULL, default true | |

Index: `idx_schedule_window (is_active, start_at, end_at)`.

### 2.4 CLIENT
Pairing via kode 6 digit (DEC-004). `status`: `PENDING`→`PAIRED`→`REVOKED`. `token_hash` hanya terisi setelah approve; `pairing_expires_at` = TBD (lihat PRD §9).

| Kolom | Tipe | Constraint | Keterangan |
|:---|:---|:---|:---|
| id | uuid | PK | |
| device_name | text | NULL | diisi saat approve |
| pairing_code | char(6) | UNIQUE, NOT NULL | ditampilkan TV |
| status | enum ClientStatus | NOT NULL, default PENDING | |
| token_hash | text | UNIQUE, NULL | token per-device |
| pairing_expires_at | timestamptz | NULL | TBD |
| last_sync_at | timestamptz | NULL | monitoring FR-04 |
| last_manifest_hash | text | NULL | deteksi diff |

Index: `idx_client_status (status)`.

## 3. Prisma Schema

```prisma
enum MediaType { VIDEO IMAGE TEXT HTML }
enum ClientStatus { PENDING PAIRED REVOKED }

model Media {
  id          String    @id @default(uuid()) @db.Uuid
  type        MediaType
  filename    String
  mimeType    String    @map("mime_type")
  sizeBytes   Int       @map("size_bytes")
  sha256      String    @unique
  storagePath String    @map("storage_path")
  textContent String?   @map("text_content")
  createdAt   DateTime  @default(now()) @map("created_at") @db.Timestamptz
  items       PlaylistItem[]

  @@index([type])
  @@index([createdAt(sort: Desc)])
  @@map("media")
}

model Playlist {
  id        String         @id @default(uuid()) @db.Uuid
  name      String
  version   Int            @default(1)
  updatedAt DateTime       @updatedAt @map("updated_at") @db.Timestamptz
  items     PlaylistItem[]
  schedules Schedule[]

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

model Schedule {
  id         String   @id @default(uuid()) @db.Uuid
  playlistId String   @map("playlist_id") @db.Uuid
  startAt    DateTime @map("start_at") @db.Timestamptz
  endAt      DateTime? @map("end_at") @db.Timestamptz
  priority   Int      @default(0)
  isActive   Boolean  @default(true) @map("is_active")
  playlist   Playlist @relation(fields: [playlistId], references: [id], onDelete: Cascade)

  @@index([isActive, startAt, endAt])
  @@map("schedule")
}

model Client {
  id                String       @id @default(uuid()) @db.Uuid
  deviceName        String?      @map("device_name")
  pairingCode       String       @unique @map("pairing_code") @db.Char(6)
  status            ClientStatus @default(PENDING)
  tokenHash         String?      @unique @map("token_hash")
  pairingExpiresAt  DateTime?    @map("pairing_expires_at") @db.Timestamptz
  lastSyncAt        DateTime?    @map("last_sync_at") @db.Timestamptz
  lastManifestHash  String?      @map("last_manifest_hash")

  @@index([status])
  @@map("client")
}
```

> Catatan: tidak ada partial unique index pada skema ini, sehingga tidak diperlukan raw SQL migration tambahan. `pairing_code` unik global; kode kedaluwarsa (`pairing_expires_at`) ditangani di layer aplikasi dengan regenerasi kode, bukan constraint DB.