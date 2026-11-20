# TASKS.md: Sinkro

## 1. Prinsip Backlog

Setiap task adalah **slice end-to-end yang terlihat pengguna** (bukan layer teknis). Task diurutkan berdasarkan dependensi; task tanpa prasyarat terpenuhi ditandai **BLOCKED** beserta nama keputusan yang belum final. Status implementasi **belum** diklaim selesai pada dokumen ini.

**Keputusan TBD yang memblokir:** masa berlaku `pairing_code` (PRD §9), batas ukuran unggah per tipe (FEATURES F1.4), kebijakan dedup `sha256` (F1.4), tie-break `priority` (F2.3), zona waktu render (F2.2), interval polling final (usul 60s), alert disk usage (F1.4).

## 2. Ringkasan Task

| ID | Judul | FR | DEC | Blocked By |
|:---|:---|:---|:---|:---|
| TASK-01 | Fondasi proyek & auth Clerk | FR-04 | DEC-005 | — |
| TASK-02 | Unggah & kelola media | FR-01 | DEC-002 | TASK-01 |
| TASK-03 | Playlist berurutan | FR-02 | DEC-003 | TASK-02 |
| TASK-04 | Jadwal tayang otomatis | FR-03 | DEC-003 | TASK-03 |
| TASK-05 | Registrasi & pairing client | FR-05, FR-06 | DEC-004 | TASK-01 |
| TASK-06 | Manifest & auto sync pull | FR-07, FR-08 | DEC-001 | TASK-04, TASK-05 |
| TASK-07 | Revoke & monitoring status | FR-04, FR-09, FR-10 | DEC-001, DEC-004 | TASK-06 |

## 3. Detail Task

### TASK-01 — Fondasi Proyek & Auth Clerk
- **Tujuan:** Docker Compose (Postgres 16, Express 5, Next.js 15) berjalan; Clerk v6 melindungi `/api/v1/admin/*` dengan role `ADMIN`/`OPERATOR`.
- **Sumber:** PRD §5, §6; API §1. **DEC:** DEC-005 (shell UI neo brutalism).
- **Blocked by:** —
- **Acceptance:** `docker compose up` menyalakan 3 service; request tanpa JWT ke `/api/v1/admin/*` → `401 UNAUTHORIZED`; role salah → `403`.
- **Verifikasi:** `curl` tanpa/token salah; cek layout dashboard memakai border tebal + blok warna.

### TASK-02 — Unggah & Kelola Media
- **Tujuan:** Operator mengunggah `VIDEO/IMAGE/TEXT/HTML`, metadata + `sha256` tersimpan, berkas di local filesystem.
- **Sumber:** FR-01; API §3.4; DATABASE §2.1. **DEC:** DEC-002.
- **Blocked by:** TASK-01.
- **Acceptance:** unggah valid → `201` + record; tipe/MIME tak didukung → `400 VALIDATION_ERROR`, tanpa record; `sha256` terhitung.
- **Verifikasi:** `POST /api/v1/admin/media` (multipart) untuk 4 tipe; uji MIME palsu (`.mp4` berisi teks).
- **BLOCKED (parsial):** batas ukuran per tipe & kebijakan dedup = **TBD** (FEATURES F1.4). Implementasi dedup ditunda sampai nilai ditetapkan.

### TASK-03 — Playlist Berurutan
- **Tujuan:** Operator menyusun playlist (`position` unik, `duration_sec`), `version` naik tiap perubahan.
- **Sumber:** FR-02; DATABASE §2.2. **DEC:** DEC-003.
- **Blocked by:** TASK-02.
- **Acceptance:** simpan urutan → `PLAYLIST.version` bertambah; `position` duplikat → `409 CONFLICT`.
- **Verifikasi:** query Prisma `playlist.updatedAt`/`version` sebelum–sesudah edit.

### TASK-04 — Jadwal Tayang Otomatis
- **Tujuan:** Operator membuat `Schedule` (`start_at`, `end_at`, `priority`, `is_active`); server memilih jadwal aktif.
- **Sumber:** FR-03; DATABASE §2.3; FEATURES F2.2. **DEC:** DEC-003.
- **Blocked by:** TASK-03.
- **Acceptance:** `POST /api/v1/admin/schedules` valid → `201`; query jadwal aktif = `is_active AND start_at <= now < end_at ORDER BY priority DESC LIMIT 1`; playlist invalid → `400`.
- **Verifikasi:** dua schedule overlap → pemenang deterministik via `priority`.
- **BLOCKED (parsial):** tie-break `priority` sama & zona waktu render = **TBD** (F2.3, F2.2).

### TASK-05 — Registrasi & Pairing Client
- **Tujuan:** Client boot → `POST /api/v1/client/register` (status `PENDING`, kode 6 digit tampil di TV); Admin approve via `POST /api/v1/admin/clients/pair` → `device_token` sekali.
- **Sumber:** FR-05, FR-06; API §3.1–3.2; DATABASE §2.4. **DEC:** DEC-004.
- **Blocked by:** TASK-01.
- **Acceptance:** register → `201` + `pairing_code`; approve valid → `200` + `device_token` + `token_hash` tersimpan; kode salah → `404`; non-ADMIN → `403`; brute-force → `429`.
- **Verifikasi:** uji `410 GONE` setelah kode kedaluwarsa; cek plaintext token tidak tersimpan.
- **BLOCKED (parsial):** masa berlaku `pairing_code` = **TBD** (PRD §9) — nilai `pairing_expires_at` & rotasi menunggu keputusan.

### TASK-06 — Manifest & Auto Sync Pull
- **Tujuan:** Client `APPROVED` polling `GET /api/v1/client/manifest`, unduh item dengan `sha256` berbeda, putar sesuai jadwal; fallback konten default.
- **Sumber:** FR-07, FR-08; API §3.3; FEATURES F4. **DEC:** DEC-001.
- **Blocked by:** TASK-04, TASK-05.
- **Acceptance:** `since` == versi terkini → `200` + playlist kosong; token `PENDING`/`REVOKED` → `401`/`403`; tanpa jadwal aktif → `[]` atau default; HTML dirender di sandbox iframe.
- **Verifikasi:** ubah playlist → `manifest_version` naik dalam ≤ 2× `poll_interval_seconds`; simulasi offline → cache terakhir + retry backoff.
- **BLOCKED (parsial):** interval polling final = **TBD** (usul 60s, PRD §9).

### TASK-07 — Revoke & Monitoring Status
- **Tujuan:** Admin unpair client (`REVOKED`), dashboard menampilkan `ONLINE/OFFLINE`, `last_sync_at`, `last_manifest_hash`; audit log mencatat aksi.
- **Sumber:** FR-04, FR-09, FR-10; DATABASE §2.4. **DEC:** DEC-001, DEC-004.
- **Blocked by:** TASK-06.
- **Acceptance:** revoke → request manifest berikutnya `401`; status client berubah dari `last_sync_at`; audit entry tercatat.
- **Verifikasi:** cek `last_sync_at` bergerak tiap polling; uji audit log pairing/revoke/sync gagal.
- **BLOCKED (parsial):** ambang `ONLINE/OFFLINE` berbasis interval & alert disk usage = **TBD** (PRD §8).

<!-- SDD_SOURCE_DOCS: api,database,decisions,design,features,prd -->
