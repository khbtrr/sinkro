# TASKS.md: Sinkro

## 1. Prinsip Backlog

Setiap task adalah slice end-to-end yang terlihat pengguna (bukan layer teknis semata). Task diurutkan berdasarkan dependensi teknis dan fungsional. Seluruh keputusan produk yang sebelumnya berstatus TBD telah disepakati pada DEC-006 sampai DEC-020, sehingga tidak ada task yang terblokir oleh keputusan desain yang belum jelas.

## 2. Ringkasan Task

| ID | Judul | FR | DEC | Blocked By | Status |
|:---|:---|:---|:---|:---|:---|
| TASK-01 | Fondasi proyek & auth Clerk | FR-04 | DEC-005, DEC-006, DEC-007, DEC-020 | - | COMPLETED |
| TASK-02 | Unggah & kelola media | FR-01 | DEC-002, DEC-012, DEC-013, DEC-017, DEC-018 | TASK-01 | COMPLETED |
| TASK-03 | Playlist berurutan | FR-02 | DEC-003, DEC-016 | TASK-02 | COMPLETED |
| TASK-04 | Jadwal tayang otomatis | FR-03 | DEC-003, DEC-014, DEC-015 | TASK-03 | COMPLETED |
| TASK-05 | Registrasi & pairing client | FR-05, FR-06 | DEC-004, DEC-008, DEC-009, DEC-011 | TASK-01 | COMPLETED |
| TASK-06 | Manifest & auto sync pull | FR-07, FR-08 | DEC-001, DEC-008, DEC-010, DEC-016 | TASK-04, TASK-05 | COMPLETED |
| TASK-07 | Revoke & monitoring status | FR-04, FR-09, FR-10 | DEC-001, DEC-004, DEC-009, DEC-010, DEC-018 | TASK-06 | COMPLETED |

## 3. Detail Task

### TASK-01: Fondasi Proyek & Auth Clerk
- Tujuan: Monorepo pnpm dengan Docker Compose (PostgreSQL 16, Express 5, Next.js 15, Vite player, Caddy) berjalan; Clerk v6 melindungi `/api/v1/admin/*` dengan role `ADMIN`/`OPERATOR`. Shell dashboard neo brutalism siap pakai.
- Sumber: PRD §5, §6; API §1; DESIGN §4, §5. DEC: DEC-005, DEC-006, DEC-007, DEC-020.
- Dependensi: -
- Acceptance Criteria:
  1. `docker compose up` berhasil menjalankan service (caddy, api, web, player, postgres).
  2. Request tanpa JWT ke `/api/v1/admin/*` menghasilkan HTTP 401 UNAUTHORIZED.
  3. Request dengan role selain ADMIN/OPERATOR menghasilkan HTTP 403 FORBIDDEN.
  4. Shell dashboard neo brutalism (krem kertas #F5F0E8, border 2px solid, Space Grotesk) tampil konsisten dan responsif.
- Verifikasi: Uji API via curl / Vitest dengan mocking JWT Clerk; verifikasi login web dashboard via browser.

### TASK-02: Unggah & Kelola Media
- Tujuan: Operator/Admin dapat mengunggah VIDEO (500 MB), IMAGE (20 MB), HTML zip (50 MB), dan membuat TEXT (64 KB). Metadata dan sha256 tersimpan di PostgreSQL; berkas di local filesystem; halaman Media menampilkan master-detail dan sisa disk.
- Sumber: FR-01; API §3.4, §4.4, §4.5, §4.6; DATABASE §2.1. DEC: DEC-002, DEC-012, DEC-013, DEC-017, DEC-018.
- Dependensi: TASK-01.
- Acceptance Criteria:
  1. Unggah berkas valid menghasilkan 201 Created, metadata tersimpan, hash sha256 terhitung.
  2. Unggah berkas melebihi batas atau MIME palsu ditolak dengan 413 atau 400 tanpa menyimpan berkas di disk.
  3. Unggah berkas dengan sha256 yang sudah ada ditolak dengan 409 CONFLICT (DEC-012).
  4. Bundel zip HTML divalidasi memiliki `index.html` di root dan bebas dari exploit path traversal zip-slip.
  5. Hapus media yang masih dipakai playlist ditolak dengan 409 CONFLICT dan mencantumkan nama playlist (DEC-017).
  6. Halaman media menampilkan kapasitas disk dan banner peringatan saat sisa ruang < 10% (DEC-018).
- Verifikasi: Uji API via Vitest + Supertest untuk semua batas ukuran, dedup, dan MIME; uji master-detail UI.

### TASK-03: Playlist Berurutan
- Tujuan: Operator dapat menyusun playlist berisi media terurut, mengatur durasi tayang per item, dan menandai playlist default.
- Sumber: FR-02; DATABASE §2.2; API §4.7. DEC: DEC-003, DEC-016.
- Dependensi: TASK-02.
- Acceptance Criteria:
  1. Simpan susunan item playlist menaikkan `version` playlist secara transaksional.
  2. Satu playlist dapat ditandai sebagai `is_default = true`, otomatis melepas status default dari playlist lain (DEC-016).
  3. UI split-pane playlist builder mendukung drag-and-drop dan navigasi keyboard (tombol naik/turun).
  4. Validasi mencegah posisi duplikat (HTTP 409 CONFLICT).
- Verifikasi: Uji transaksional penggantian items via Vitest; uji antarmuka builder playlist.

### TASK-04: Jadwal Tayang Otomatis
- Tujuan: Operator dapat membuat jadwal tayang (Schedule) dengan waktu mulai/selesai dalam zona WIB; backend mengevaluasi jadwal aktif secara deterministik.
- Sumber: FR-03; DATABASE §2.3; FEATURES §3.2; API §4.8. DEC: DEC-003, DEC-014, DEC-015.
- Dependensi: TASK-03.
- Acceptance Criteria:
  1. Pembuatan jadwal dengan input waktu WIB tersimpan dalam format UTC; `end_at` bersifat opsional (DEC-015).
  2. Query jadwal aktif mengevaluasi tumpang tindih dengan urutan tie-break: `priority DESC`, lalu `start_at DESC`, lalu `created_at DESC` (DEC-015).
  3. Validasi menolak `end_at <= start_at` dengan HTTP 400.
  4. Halaman jadwal menampilkan tabel padat status penayangan ("Sedang tayang", "Terjadwal", "Selesai").
- Verifikasi: Unit test resolusi jadwal aktif untuk berbagai kombinasi waktu, durasi, dan prioritas.

### TASK-05: Registrasi & Pairing Client
- Tujuan: TV client boot menampilkan kode 6 digit; Admin melakukan approve di dashboard; player mengambil token dan siap polling.
- Sumber: FR-05, FR-06; API §3.1, §3.2, §4.1; DATABASE §2.4. DEC: DEC-004, DEC-008, DEC-009, DEC-011.
- Dependensi: TASK-01.
- Acceptance Criteria:
  1. Client mendaftar dengan fingerprint dan menerima kode 6 digit berlaku 10 menit (DEC-011).
  2. Player melakukan polling ke `/api/v1/client/pairing-status` setiap 5 detik.
  3. Admin memasukkan kode valid di dashboard, status client berubah menjadi `APPROVED`.
  4. Player TV menerima `device_token`, menyimpannya secara lokal, dan beralih ke layar pemutar.
  5. Proteksi rate-limit: maksimal 5 kegagalan per menit, kunci 15 menit jika 10 kali gagal berurutan (DEC-011).
  6. Percobaan kode kedaluwarsa menghasilkan HTTP 410 GONE.
- Verifikasi: Uji alur pairing end-to-end via Playwright; verifikasi token di DB tersimpan sebagai hash SHA-256.

### TASK-06: Manifest & Auto Sync Pull
- Tujuan: Client berstatus APPROVED melakukan polling manifest tiap 60 detik, mengunduh media yang berubah ke Cache API, dan memutar konten secara offline-ready.
- Sumber: FR-07, FR-08; API §3.3, §3.4; FEATURES §5. DEC: DEC-001, DEC-008, DEC-010, DEC-016.
- Dependensi: TASK-04, TASK-05.
- Acceptance Criteria:
  1. Polling dengan hash `since` yang sama menghasilkan respons `{ unchanged: true }` tanpa unduh ulang (DEC-016).
  2. Jika jadwal berubah, client menerima manifest baru (efektif <= 120 detik, DEC-010) dan mengunduh berkas yang sha256-nya belum ada di cache.
  3. Media tersimpan di Cache API browser Chromium kiosk (DEC-008).
  4. Pemutar menayangkan media berurutan sesuai durasi; jika offline, pemutar tetap memutar cache terakhir.
  5. Jika tidak ada jadwal aktif, pemutar beralih ke playlist default (DEC-016) atau standby screen.
  6. Konten HTML dirender di dalam iframe bersandbox aman.
- Verifikasi: Uji pemutusan koneksi jaringan; verifikasi cache offline tetap berjalan di player browser.

### TASK-07: Revoke & Monitoring Status
- Tujuan: Admin dapat mencabut izin client TV; dashboard memantau status ONLINE/OFFLINE; riwayat audit log tersimpan selama 180 hari.
- Sumber: FR-04, FR-09, FR-10; DATABASE §2.4, §2.5; API §4.2, §4.3, §4.9. DEC: DEC-001, DEC-004, DEC-009, DEC-010, DEC-018.
- Dependensi: TASK-06.
- Acceptance Criteria:
  1. Revoke client oleh admin mengubah status menjadi `REVOKED` dan menghapus token hash.
  2. Request berikutnya dari client yang di-revoke menghasilkan HTTP 401 UNAUTHORIZED, dan player otomatis reset menampilkan kode pairing baru (DEC-009).
  3. Status client otomatis berubah menjadi `OFFLINE` jika tidak ada request lebih dari 180 detik (DEC-010).
  4. Aksi upload, hapus, ubah jadwal, pair, revoke, dan sync gagal tercatat di tabel audit log (DEC-018).
  5. Scheduled task harian membersihkan entri audit log yang berusia lebih dari 180 hari.
- Verifikasi: Uji revoke dan pantau transisi UI player; uji filter dan retensi audit log.
