# API.md: Sinkro

## 1. Autentikasi & Otorisasi

Sinkro memakai **dua jalur autentikasi terpisah** yang tidak boleh saling silang:

| Aktor | Mekanisme | Header | Catatan |
|:---|:---|:---|:---|
| Admin / Operator | Clerk v6 (session JWT) | `Authorization: Bearer <clerk_session_jwt>` | Verifikasi via Clerk middleware di Express 5 |
| Client Device (TV) | Device token (opaque, per-device) | `X-Client-Token: <device_token>` | Diterbitkan saat pairing di-approve (DEC-004) |

**Aturan otorisasi:**
- Endpoint `/api/v1/admin/*` hanya menerima Clerk JWT dengan role `ADMIN` atau `OPERATOR` (role dibaca dari Clerk `publicMetadata.role`).
- Endpoint `/api/v1/client/*` **hanya** menerima `X-Client-Token` yang valid dan berstatus `APPROVED`. Token `PENDING`/`REVOKED` → `401`.
- Token client disimpan sebagai hash SHA-256 di kolom `token_hash`; plaintext hanya dikembalikan sekali saat approve (lihat §3.3).

## 2. Format Respons Standar & Paginasi

- **Sukses:** `{ "data": <object|array>, "meta"?: {...} }` dengan HTTP `2xx`.
- **Error:** `{ "error": { "code": "STRING_CODE", "message": "pesan manusiawi", "details"?: {...} } }` dengan HTTP `4xx/5xx`. Kode error: `UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION_ERROR`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `INTERNAL`.
- **Paginasi (cursor-based):** query `?limit=20&cursor=<id>` → respons `{ "data": [...], "meta": { "next_cursor": "string|null", "has_more": boolean } }`.

## 3. Endpoint API

### 3.1 Registrasi Client (Auto-Registrasi)

**`POST /api/v1/client/register`** — Client baru mendaftar dan menerima kode pairing 6 digit (DEC-004, FR-06).

- **Auth:** Public (rate-limited: 5 req/menit per IP).
- **Request Body:**
```json
{
  "device_fingerprint": "sha256-of-hardware-id",
  "device_name": "TV Meja Piket Lt.1",
  "app_version": "1.0.0"
}
```
- **Response `201`:**
```json
{
  "data": {
    "client_id": "cl_01HX...",
    "pairing_code": "482913",
    "pairing_expires_at": "TBD",
    "status": "PENDING"
  }
}
```
- **Status Codes:** `201` dibuat · `400 VALIDATION_ERROR` · `409 CONFLICT` (fingerprint sudah terdaftar) · `429 RATE_LIMITED`.
- **Catatan:** Masa berlaku `pairing_code` = **TBD** (PRD §9). Kode dirotasi jika kedaluwarsa.

### 3.2 Approve Pairing Client

**`POST /api/v1/admin/clients/pair`** — Admin memasukkan kode 6 digit untuk approve client (FR-05, DEC-004).

- **Auth:** Clerk JWT, role `ADMIN`.
- **Request Body:**
```json
{ "pairing_code": "482913" }
```
- **Response `200`:**
```json
{
  "data": {
    "client_id": "cl_01HX...",
    "status": "APPROVED",
    "device_token": "sinkro_dt_9f2c...",
    "approved_at": "2025-01-15T08:30:00Z"
  }
}
```
- **Status Codes:** `200` · `400 VALIDATION_ERROR` (format bukan 6 digit) · `403 FORBIDDEN` (bukan ADMIN) · `404 NOT_FOUND` (kode tidak ada) · `410 GONE` (kode kedaluwarsa) · `429 RATE_LIMITED` (mitigasi brute-force, PRD §8).
- **Aturan:** `device_token` plaintext **hanya** dikembalikan di respons ini; server menyimpan `token_hash`. Client menyimpan token secara lokal untuk polling berikutnya.

### 3.3 Ambil Manifest Konten (Auto Sync Pull)

**`GET /api/v1/client/manifest`** — Client polling berkala untuk mendapatkan manifest konten aktif (DEC-001, FR-07). Endpoint inti sistem.

- **Auth:** `X-Client-Token` (status `APPROVED`).
- **Query:** `?since=<manifest_version>` (opsional; `0` = full manifest).
- **Response `200`:**
```json
{
  "data": {
    "manifest_version": 42,
    "poll_interval_seconds": 60,
    "playlist": {
      "schedule_id": "sch_01HX...",
      "items": [
        {
          "media_id": "md_01HX...",
          "type": "VIDEO",
          "sha256": "a3f1...",
          "size_bytes": 73400320,
          "download_url": "/api/v1/client/media/md_01HX.../content",
          "duration_seconds": 30,
          "order": 1
        },
        {
          "media_id": "md_01HY...",
          "type": "HTML",
          "sha256": "b9c2...",
          "size_bytes": 204800,
          "download_url": "/api/v1/client/media/md_01HY.../content",
          "duration_seconds": 45,
          "order": 2
        }
      ]
    }
  }
}
```
- **Status Codes:** `200` · `401 UNAUTHORIZED` (token invalid/revoked) · `403 FORBIDDEN` (status `PENDING`).
- **Aturan bisnis:** `poll_interval_seconds` default **60** (PRD FR-07 usul). Jika `since` == `manifest_version` terkini → server tetap `200` dengan `playlist` kosong + `manifest_version` sama (client tidak unduh ulang). `download_url` relatif terhadap base URL server; client mengunduh hanya item yang `sha256` berbeda dari cache lokal. Fallback: jika tidak ada jadwal aktif → `playlist.items` berisi konten default (FR-08) atau `[]` bila default belum diset.

### 3.4 Unggah Media

**`POST /api/v1/admin/media`** — Operator/Admin mengunggah media (FR-01, DEC-002).

- **Auth:** Clerk JWT, role `ADMIN` atau `OPERATOR`.
- **Request:** `multipart/form-data` — field `file` (binary), `type` (`VIDEO|IMAGE|TEXT|HTML`), `title` (string).
- **Response `201`:**
```json
{
  "data": {
    "id": "md_01HX...",
    "type": "VIDEO",
    "filename": "pengumuman.mp4",
    "mime_type": "video/mp4",
    "size_bytes": 73400320,
    "sha256": "a3f1...",
    "storage_path": "/data/media/md_01HX.../pengumuman.mp4",
    "created_at": "2025-01-15T08:00:00Z"
  }
}
```
- **Status Codes:** `201` · `400 VALIDATION_ERROR` (tipe/MIME tidak diizinkan) · `413 PAYLOAD_TOO_LARGE` (batas ukuran = **TBD**) · `403 FORBIDDEN`.

### 3.5 Buat Jadwal Tayang

**`POST /api/v1/admin/schedules`** — Operator/Admin membuat jadwal playlist (FR-03, DEC-003).

- **Auth:** Clerk JWT, role `ADMIN` atau `OPERATOR`.
- **Request Body:**
```json
{
  "name": "Jadwal Pagi",
  "playlist_id": "pl_01HX...",
  "start_at": "2025-01-16T06:00:00+07:00",
  "end_at": "2025-01-16T12:00:00+07:00",
  "priority": 10,
  "is_active": true
}
```
- **Response `201`:**
```json
{
  "data": {
    "id": "sch_01HX...",
    "name": "Jadwal Pagi",
    "playlist_id": "pl_01HX...",
    "start_at": "2025-01-16T06:00:00+07:00",
    "end_at": "2025-01-16T12:00:00+07:00",
    "priority": 10,
    "is_active": true,
    "created_at": "2025-01-15T08:10:00Z"
  }
}
```
- **Status Codes:** `201` · `400 VALIDATION_ERROR` (`end_at` ≤ `start_at`) · `404 NOT_FOUND` (playlist tidak ada) · `403 FORBIDDEN`.
- **Aturan bisnis:** Saat jadwal aktif berubah, `manifest_version` di-increment sehingga client mendeteksi perubahan pada polling berikutnya (efektif ≤ 2× interval, PRD §5). Resolusi konflik antar jadwal overlap menggunakan `priority` tertinggi (nilai default & tie-breaker = **TBD**).

## 4. Ringkasan Endpoint

| Method | Path | Auth | Fungsi | FR/DEC |
|:---|:---|:---|:---|:---|
| POST | `/api/v1/client/register` | Public | Registrasi + kode pairing | FR-06, DEC-004 |
| POST | `/api/v1/admin/clients/pair` | Clerk ADMIN | Approve pairing | FR-05, DEC-004 |
| GET | `/api/v1/client/manifest` | Device token | Polling manifest & sync | FR-07, DEC-001 |
| POST | `/api/v1/admin/media` | Clerk ADMIN/OPERATOR | Unggah media | FR-01, DEC-002 |
| POST | `/api/v1/admin/schedules` | Clerk ADMIN/OPERATOR | Buat jadwal tayang | FR-03, DEC-003 |

Endpoint unpair (FR-09), audit log (FR-10), dan unduh konten (`/api/v1/client/media/:id/content`) mengikuti pola auth yang sama; detail kontraknya **TBD** pada iterasi berikutnya.