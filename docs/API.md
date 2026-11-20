# API.md: Sinkro

## 1. Autentikasi & Otorisasi

Sinkro memakai dua jalur autentikasi terpisah yang tidak boleh saling silang:

| Aktor | Mekanisme | Header | Catatan |
|:---|:---|:---|:---|
| Admin / Operator | Clerk v6 (session JWT) | `Authorization: Bearer <clerk_session_jwt>` | Verifikasi via Clerk middleware di Express 5 (DEC-006) |
| Client Device (TV) | Device token (opaque, per-device) | `X-Client-Token: <device_token>` | Diterbitkan saat pairing di-approve (DEC-004, DEC-009) |

Aturan otorisasi:
- Endpoint `/api/v1/admin/*` hanya menerima Clerk JWT dengan role `ADMIN` atau `OPERATOR` (role dibaca dari Clerk `publicMetadata.role`).
- Aksi pairing approve (`/api/v1/admin/clients/pair`) dan revoke (`/api/v1/admin/clients/:id/revoke`) hanya dapat dilakukan oleh role `ADMIN`.
- Endpoint `/api/v1/client/*` (kecuali register dan polling status pairing) hanya menerima `X-Client-Token` yang valid dan berstatus `APPROVED`. Token berstatus `PENDING` atau `REVOKED` menghasilkan HTTP 401.
- Token client disimpan sebagai hash SHA-256 di kolom `token_hash`. Plaintext token hanya dikembalikan satu kali saat player melakukan polling status pairing setelah disetujui.

## 2. Format Respons Standar & Paginasi

- Sukses: `{ "data": <object|array>, "meta"?: {...} }` dengan HTTP 2xx.
- Error: `{ "error": { "code": "STRING_CODE", "message": "pesan manusiawi", "details"?: {...} } }` dengan HTTP 4xx/5xx.
  - Kode error umum: `UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION_ERROR`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `PAYLOAD_TOO_LARGE`, `INTERNAL`.
- Paginasi cursor-based: query `?limit=20&cursor=<id>` menghasilkan respons:
  ```json
  {
    "data": [...],
    "meta": {
      "next_cursor": "string|null",
      "has_more": false
    }
  }
  ```

## 3. Endpoint Client

### 3.1 Registrasi Client (Auto-Registrasi)

`POST /api/v1/client/register`

Client baru atau client yang di-revoke mendaftar dan menerima kode pairing 6 digit (DEC-004, DEC-009, FR-06).

- Auth: Public (rate limit: 5 req/menit per IP).
- Request Body:
  ```json
  {
    "device_fingerprint": "sha256-or-uuid-of-hardware",
    "device_name": "TV Meja Piket Lt.1",
    "app_version": "1.0.0"
  }
  ```
- Response `201`:
  ```json
  {
    "data": {
      "client_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
      "pairing_code": "482913",
      "pairing_expires_at": "2026-11-20T09:40:00Z",
      "status": "PENDING"
    }
  }
  ```
- Status Codes: `201 Created`, `400 VALIDATION_ERROR`, `429 RATE_LIMITED`.
- Aturan bisnis:
  - Masa berlaku kode pairing adalah 10 menit (DEC-011).
  - Jika `device_fingerprint` sudah terdaftar dengan status `REVOKED` atau `PENDING`, record lama diperbarui (reset ke `PENDING`, generate kode baru, perbarui `pairing_expires_at`), bukan menghasilkan 409 (DEC-009).

### 3.2 Polling Status Pairing Client

`GET /api/v1/client/pairing-status`

Player TV memanggil endpoint ini secara berkala (misal tiap 5 detik) saat menampilkan layar pairing kode 6 digit.

- Auth: Header `X-Client-Id: <client_id>` dan `X-Pairing-Code: <pairing_code>`.
- Response `200` (Masih Menunggu):
  ```json
  {
    "data": {
      "status": "PENDING",
      "pairing_expires_at": "2026-11-20T09:40:00Z"
    }
  }
  ```
- Response `200` (Telah Disetujui):
  ```json
  {
    "data": {
      "status": "APPROVED",
      "device_token": "sinkro_dt_9f2c8d7e6a5b4c3d2e1f0a9b8c7d6e5f"
    }
  }
  ```
- Status Codes: `200 OK`, `404 NOT_FOUND`, `410 GONE` (jika kode sudah kedaluwarsa).
- Aturan bisnis: Plaintext `device_token` hanya dikirimkan pada respons saat status pertama kali berubah menjadi `APPROVED`. Pada pemanggilan berikutnya setelah token diserahkan, endpoint mengembalikan status `APPROVED` tanpa token.

### 3.3 Ambil Manifest Konten (Auto Sync Pull)

`GET /api/v1/client/manifest`

Client polling berkala untuk mendapatkan manifest konten aktif (DEC-001, DEC-010, DEC-016, FR-07).

- Auth: Header `X-Client-Token: <device_token>`.
- Query: `?since=<manifest_version_hash>` (opsional).
- Response `200` (Konten Unchanged):
  ```json
  {
    "data": {
      "unchanged": true,
      "manifest_version": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "poll_interval_seconds": 60
    }
  }
  ```
- Response `200` (Ada Jadwal Aktif atau Berubah):
  ```json
  {
    "data": {
      "unchanged": false,
      "manifest_version": "a1b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef0",
      "poll_interval_seconds": 60,
      "schedule_id": "c1f7b8d0-6f8e-4a6c-9c7f-0e1d2c3b4a5f",
      "playlist_id": "d2e8c9a1-7f9a-4b7d-8d8a-1f2e3d4c5b6a",
      "playlist_name": "Informasi Utama Piket",
      "items": [
        {
          "media_id": "a3f1b2c3-4d5e-6f7a-8b9c-0d1e2f3a4b5c",
          "title": "Sosialisasi Standar Operasional",
          "type": "VIDEO",
          "sha256": "8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4",
          "size_bytes": 73400320,
          "download_url": "/api/v1/client/media/a3f1b2c3-4d5e-6f7a-8b9c-0d1e2f3a4b5c/content",
          "duration_seconds": 30,
          "position": 1
        },
        {
          "media_id": "b9c2d3e4-5f6a-7b8c-9d0e-1f2a3b4c5d6e",
          "title": "Pengumuman Piket Hari Ini",
          "type": "TEXT",
          "sha256": "4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a",
          "size_bytes": 1024,
          "text_content": "Piket Malam: Tim Bravo. Harap koordinasi ke posko utama.",
          "download_url": "/api/v1/client/media/b9c2d3e4-5f6a-7b8c-9d0e-1f2a3b4c5d6e/content",
          "duration_seconds": 15,
          "position": 2
        }
      ]
    }
  }
  ```
- Status Codes: `200 OK`, `401 UNAUTHORIZED` (token invalid atau berstatus REVOKED), `403 FORBIDDEN` (status PENDING).
- Aturan bisnis:
  - Setiap request memperbarui `last_seen_at` client.
  - Manifest version dihitung sebagai hash sha256 dari gabungan (`schedule_id`, `playlist_version`, dan daftar `sha256` media terurut position).
  - Jika tidak ada jadwal aktif yang memenuhi rentang waktu saat ini, sistem mengambil playlist default (`is_default = true`, DEC-016). Jika playlist default juga belum diatur, `items` bernilai `[]`.

### 3.4 Streaming dan Unduh Konten Media

`GET /api/v1/client/media/:id/content`

Client mengunduh atau streaming berkas media untuk disimpan di cache lokal (DEC-008).

- Auth: Header `X-Client-Token: <device_token>`.
- Header Request Opsional: `Range: bytes=0-1048575`.
- Response: Stream binary dengan headers `Content-Type`, `Content-Length`, `Accept-Ranges: bytes`, `ETag: "<sha256>"`, dan `Cache-Control: public, max-age=31536000, immutable`.
- Status Codes: `200 OK`, `206 Partial Content`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.

---

## 4. Endpoint Admin & Operator

### 4.1 Approve Pairing Client

`POST /api/v1/admin/clients/pair`

Admin memasukkan kode 6 digit dari layar TV untuk menyetujui perangkat (DEC-004, DEC-011, FR-05).

- Auth: Clerk JWT, role `ADMIN`.
- Request Body:
  ```json
  {
    "pairing_code": "482913",
    "device_name": "TV Meja Piket Lt.1"
  }
  ```
- Response `200`:
  ```json
  {
    "data": {
      "client_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
      "device_name": "TV Meja Piket Lt.1",
      "status": "APPROVED",
      "approved_at": "2026-11-20T09:35:00Z"
    }
  }
  ```
- Status Codes: `200 OK`, `400 VALIDATION_ERROR`, `403 FORBIDDEN` (bukan ADMIN), `404 NOT_FOUND` (kode tidak ditemukan), `410 GONE` (kode sudah kedaluwarsa > 10 menit), `429 RATE_LIMITED`.
- Aturan pembatasan: Maksimal 5 percobaan salah per menit per admin. Akun dikunci sementara dari aksi pairing selama 15 menit jika mencapai 10 kegagalan beruntun (DEC-011).

### 4.2 Revoke / Unpair Client

`POST /api/v1/admin/clients/:id/revoke`

Admin mencabut izin perangkat client (FR-09, DEC-009).

- Auth: Clerk JWT, role `ADMIN`.
- Response `200`:
  ```json
  {
    "data": {
      "client_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
      "status": "REVOKED",
      "revoked_at": "2026-11-20T10:00:00Z"
    }
  }
  ```
- Status Codes: `200 OK`, `403 FORBIDDEN`, `404 NOT_FOUND`.
- Efek: Kolom `token_hash` dikosongkan, status diubah ke `REVOKED`. Request manifest berikutnya dari client ini menghasilkan `401 UNAUTHORIZED`.

### 4.3 Daftar Status Client (Monitoring)

`GET /api/v1/admin/clients`

Melihat status semua client yang terdaftar (FR-04, DEC-010).

- Auth: Clerk JWT, role `ADMIN` atau `OPERATOR`.
- Response `200`:
  ```json
  {
    "data": [
      {
        "id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
        "device_name": "TV Meja Piket Lt.1",
        "app_version": "1.0.0",
        "status": "APPROVED",
        "connection_status": "ONLINE",
        "last_seen_at": "2026-11-20T10:15:30Z",
        "last_sync_at": "2026-11-20T10:15:30Z",
        "last_manifest_hash": "a1b2c3d4..."
      }
    ]
  }
  ```
- Aturan: `connection_status` bernilai `ONLINE` jika selisih waktu sekarang dengan `last_seen_at` <= 180 detik; selain itu bernilai `OFFLINE` (DEC-010).

### 4.4 Unggah Berkas Media

`POST /api/v1/admin/media`

Unggah berkas binary `VIDEO`, `IMAGE`, atau bundle arsip `HTML` zip (DEC-002, DEC-012, FR-01).

- Auth: Clerk JWT, role `ADMIN` atau `OPERATOR`.
- Content-Type: `multipart/form-data`.
- Form Fields:
  - `file`: berkas binary.
  - `type`: `VIDEO` | `IMAGE` | `HTML`.
  - `title`: string judul media.
- Batasan Ukuran:
  - `VIDEO`: maksimal 500 MB.
  - `IMAGE`: maksimal 20 MB.
  - `HTML` zip: maksimal 50 MB.
- Response `201`:
  ```json
  {
    "data": {
      "id": "a3f1b2c3-4d5e-6f7a-8b9c-0d1e2f3a4b5c",
      "title": "Sosialisasi Standar Operasional",
      "type": "VIDEO",
      "filename": "sop_2026.mp4",
      "mime_type": "video/mp4",
      "size_bytes": 73400320,
      "sha256": "8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4",
      "storage_path": "/data/media/a3f1b2c3-4d5e-6f7a-8b9c-0d1e2f3a4b5c/sop_2026.mp4",
      "created_at": "2026-11-20T08:00:00Z"
    }
  }
  ```
- Status Codes: `201 Created`, `400 VALIDATION_ERROR` (format mime tidak sesuai magic bytes atau zip HTML tanpa index.html), `409 CONFLICT` (sha256 duplikat, menyertakan id media yang sudah ada), `413 PAYLOAD_TOO_LARGE`.

### 4.5 Buat Media Teks

`POST /api/v1/admin/media/text`

Membuat konten media tipe `TEXT` dari form dashboard (DEC-002, DEC-013).

- Auth: Clerk JWT, role `ADMIN` atau `OPERATOR`.
- Request Body (maksimal 64 KB):
  ```json
  {
    "title": "Pengumuman Piket Hari Ini",
    "content": "Piket Malam: Tim Bravo. Harap koordinasi ke posko utama."
  }
  ```
- Response `201`:
  ```json
  {
    "data": {
      "id": "b9c2d3e4-5f6a-7b8c-9d0e-1f2a3b4c5d6e",
      "title": "Pengumuman Piket Hari Ini",
      "type": "TEXT",
      "size_bytes": 58,
      "sha256": "4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a",
      "text_content": "Piket Malam: Tim Bravo. Harap koordinasi ke posko utama.",
      "created_at": "2026-11-20T08:05:00Z"
    }
  }
  ```

### 4.6 Daftar & Hapus Media

- `GET /api/v1/admin/media?type=VIDEO&limit=20&cursor=...`: List media terpaginasi.
- `DELETE /api/v1/admin/media/:id`: Hapus media.
  - Aturan: Jika media masih digunakan di dalam salah satu playlist, server menolak penghapusan dengan `409 CONFLICT` dan mengembalikan daftar nama playlist yang memakainya (DEC-017).

### 4.7 Manajemen Playlist

- `GET /api/v1/admin/playlists`: Daftar playlist beserta jumlah item dan status default.
- `POST /api/v1/admin/playlists`: Buat playlist baru `{ "name": "..." }`.
- `GET /api/v1/admin/playlists/:id`: Detail playlist beserta daftar item berurutan.
- `PUT /api/v1/admin/playlists/:id/items`: Mengganti seluruh urutan item secara transaksional.
  - Request Body:
    ```json
    {
      "items": [
        { "media_id": "uuid-1", "position": 1, "duration_sec": 30 },
        { "media_id": "uuid-2", "position": 2, "duration_sec": 15 }
      ]
    }
    ```
  - Perilaku: Memperbarui urutan, menaikkan `version + 1`, dan mencatat audit log.
- `PATCH /api/v1/admin/playlists/:id/default`: Menandai playlist ini sebagai default (`is_default = true`) dan otomatis menonaktifkan default pada playlist lain (DEC-016).
- `DELETE /api/v1/admin/playlists/:id`: Hapus playlist (hanya jika tidak dipakai di jadwal aktif).

### 4.8 Manajemen Jadwal Tayang (Schedule)

- `GET /api/v1/admin/schedules`: Daftar jadwal tayang.
- `GET /api/v1/admin/schedules/active`: Menampilkan jadwal yang sedang tayang saat ini sesuai aturan prioritas (DEC-015).
- `POST /api/v1/admin/schedules`:
  - Request Body:
    ```json
    {
      "name": "Jadwal Piket Siang",
      "playlist_id": "d2e8c9a1-7f9a-4b7d-8d8a-1f2e3d4c5b6a",
      "start_at": "2026-11-20T05:00:00Z",
      "end_at": "2026-11-20T11:00:00Z",
      "priority": 10,
      "is_active": true
    }
    ```
  - Aturan: Input zona waktu WIB dikonversi ke ISO 8601 UTC. `end_at` bersifat opsional (jika kosong, tayang terus). Jika `end_at` diisi, wajib `end_at > start_at`.
- `PATCH /api/v1/admin/schedules/:id`: Update jadwal atau nonaktifkan (`is_active: false`).
- `DELETE /api/v1/admin/schedules/:id`: Hapus jadwal.

### 4.9 Audit Log & Status Sistem

- `GET /api/v1/admin/audit?limit=20&cursor=...&action=...`: Mengambil entri audit log terpaginasi (DEC-018, FR-10).
- `GET /api/v1/admin/system/disk`: Mengambil informasi ruang disk volume media.
  - Response `200`:
    ```json
    {
      "data": {
        "total_bytes": 107374182400,
        "used_bytes": 21474836480,
        "free_bytes": 85899345920,
        "free_percentage": 80.0,
        "is_low_space": false
      }
    }
    ```
  - Aturan: `is_low_space` bernilai `true` jika `free_percentage < 10.0` (DEC-018).

---

## 5. Ringkasan Endpoint

| Method | Path | Auth | Fungsi | FR/DEC |
|:---|:---|:---|:---|:---|
| POST | `/api/v1/client/register` | Public (Rate Limited) | Registrasi client & generate kode pairing 6 digit | FR-06, DEC-004, DEC-011 |
| GET | `/api/v1/client/pairing-status` | Header Device + Kode | Polling status pairing dari player TV | DEC-004, DEC-009 |
| GET | `/api/v1/client/manifest` | Device Token | Polling berkala manifest & sinkronisasi | FR-07, DEC-001, DEC-010, DEC-016 |
| GET | `/api/v1/client/media/:id/content` | Device Token | Streaming / unduh konten media lokal | DEC-001, DEC-008 |
| POST | `/api/v1/admin/clients/pair` | Clerk ADMIN | Setujui pairing perangkat | FR-05, DEC-004, DEC-011 |
| POST | `/api/v1/admin/clients/:id/revoke` | Clerk ADMIN | Cabut izin perangkat (unpair) | FR-09, DEC-009 |
| GET | `/api/v1/admin/clients` | Clerk ADMIN/OPERATOR | Monitoring status TV (ONLINE/OFFLINE) | FR-04, DEC-010 |
| POST | `/api/v1/admin/media` | Clerk ADMIN/OPERATOR | Unggah media binary (Video/Image/HTML zip) | FR-01, DEC-002, DEC-012 |
| POST | `/api/v1/admin/media/text` | Clerk ADMIN/OPERATOR | Buat media teks judul + isi | FR-01, DEC-002, DEC-013 |
| GET | `/api/v1/admin/media` | Clerk ADMIN/OPERATOR | Daftar media terpaginasi | FR-01 |
| DELETE | `/api/v1/admin/media/:id` | Clerk ADMIN/OPERATOR | Hapus media (tolak jika masih di playlist) | DEC-017 |
| GET/POST | `/api/v1/admin/playlists` | Clerk ADMIN/OPERATOR | Kelola playlist | FR-02 |
| PUT | `/api/v1/admin/playlists/:id/items` | Clerk ADMIN/OPERATOR | Perbarui urutan item playlist transaksional | FR-02 |
| PATCH | `/api/v1/admin/playlists/:id/default`| Clerk ADMIN/OPERATOR | Set playlist default | DEC-016 |
| GET/POST | `/api/v1/admin/schedules` | Clerk ADMIN/OPERATOR | Kelola jadwal tayang | FR-03, DEC-003, DEC-015 |
| GET | `/api/v1/admin/schedules/active` | Clerk ADMIN/OPERATOR | Ambil jadwal aktif saat ini | FR-03, DEC-015 |
| GET | `/api/v1/admin/audit` | Clerk ADMIN/OPERATOR | Riwayat aktivitas dan log gagal sync | FR-10, DEC-018 |
| GET | `/api/v1/admin/system/disk` | Clerk ADMIN/OPERATOR | Informasi kapasitas penyimpanan media | DEC-018 |
