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
| TASK-08 | Skema grup + CRUD grup & anggota | FR-11 | DEC-021, DEC-023 | TASK-07 | COMPLETED |
| TASK-09 | Resolver timeline shared + target jadwal | FR-12 | DEC-021, DEC-022, DEC-023 | TASK-08 | COMPLETED |
| TASK-10 | Manifest v2, adapter v1, route heartbeat | FR-13 | DEC-025, DEC-033, DEC-034 | TASK-09 | COMPLETED |
| TASK-11 | Player 2.0: slot engine, offset jam, prefetch | FR-13 | DEC-025 | TASK-10 | COMPLETED |
| TASK-12 | Auto-update player + badge versi di dashboard | FR-14 | DEC-034 | TASK-11 | COMPLETED |
| TASK-13 | Skema `ScheduleType` + ekspansi WIB & simulator shared | FR-15, FR-16 | DEC-024, DEC-035..039 | TASK-12 | COMPLETED |
| TASK-14 | API jadwal `ONCE`/`WEEKLY`, manifest berulang, `/timeline`, & `/preview` | FR-15, FR-16 | DEC-024, DEC-032, DEC-035..039 | TASK-13 | COMPLETED |
| TASK-15 | UI Modal Buat/Edit Jadwal (`ONCE` & `WEEKLY`) + Simulator Tayangan | FR-15, FR-16 | DEC-024, DEC-032, DEC-035, DEC-036, DEC-039 | TASK-14 | COMPLETED |
| TASK-16 | UI Timeline Mingguan per Grup/Global + dialog konflik klik-untuk-edit | FR-16 | DEC-032, DEC-038 | TASK-15 | COMPLETED |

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

### TASK-08: Skema Grup + CRUD Grup & Anggota (Rilis 2.0)
- Tujuan: Menambahkan tabel `client_group`, `client_group_member`, dan `schedule_target` secara aditif dengan Prisma Migrate baseline, endpoint `/api/v1/admin/groups`, serta halaman Grup TV master-detail di dashboard.
- Sumber: FR-11; DATABASE §2.6; API §4.10; FEATURES §7. DEC: DEC-021, DEC-023.
- Dependensi: TASK-07.
- Acceptance Criteria:
  1. Migrasi skema bersifat aditif; jadwal V1 otomatis memiliki `target_all = true`.
  2. Admin dapat membuat, mengubah, mengganti anggota secara transaksional, dan menghapus grup; Operator hanya memiliki akses baca (`403 FORBIDDEN` pada mutasi).
  3. Nama grup duplikat menghasilkan `409 CONFLICT`.
  4. Hapus grup yang menjadi satu-satunya target jadwal ditolak dengan `409 CONFLICT` disertai daftar jadwal pemblokir.
  5. Seluruh mutasi grup tercatat pada tabel `audit_log`.
- Verifikasi: Integration test `groups.test.ts` + uji antarmuka halaman Grup TV.

### TASK-09: Resolver Timeline Shared + Target Jadwal (Rilis 2.0)
- Tujuan: Menyediakan evaluator timeline murni di `@sinkro/shared` (`isScheduleApplicable`, `compareSchedules`, `resolveDefault`, `buildTimeline`, `selectCurrentSlot`) dan memperluas API serta form Jadwal untuk target grup/global.
- Sumber: FR-12; FEATURES §3.2; API §4.8. DEC: DEC-021, DEC-022, DEC-023.
- Dependensi: TASK-08.
- Acceptance Criteria:
  1. Overlap jadwal dievaluasi deterministik: `priority DESC` > grup spesifik > global > `start_at DESC` > `created_at DESC`.
  2. Fallback default dievaluasi deterministik: default grup (`priority DESC`, `name ASC`) > default global > `STANDBY`.
  3. Segmen bersebelahan dengan sumber dan playlist identik digabungkan; slot ujung memakai `null` agar hash manifest stabil.
  4. `POST/PATCH /api/v1/admin/schedules` memvalidasi `target_all=false` wajib memiliki `group_ids` valid (`400`/`404`).
  5. `resolveActiveSchedule` V1 tetap lulus seluruh unit test regresi V1.
- Verifikasi: Unit test `timeline.test.ts` dan perluasan `schedules.test.ts`.

### TASK-10: Manifest v2, Adapter v1, & Route Heartbeat (Rilis 2.0)
- Tujuan: Menyediakan `GET /api/v2/client/manifest` berbasis timeline 48 jam, mengubah `GET /api/v1/client/manifest` menjadi adapter di atas timeline engine, dan memperbaiki `POST /api/v1/client/heartbeat`.
- Sumber: FR-13; API §3.3, §3.3b, §3.3c; FEATURES §5.2. DEC: DEC-025, DEC-033, DEC-034.
- Dependensi: TASK-09.
- Acceptance Criteria:
  1. `GET /api/v2/client/manifest` mengembalikan `slots`, `playlists`, `server_time`, dan `min_player_version`, serta mencatat `X-Player-Version` ke `client.app_version`.
  2. Query `?since=<hash_sama>` mengembalikan `{ unchanged: true }` tanpa payload `slots`/`playlists`.
  3. TV yang tergabung di grup menerima jadwal grupnya pada manifest v2 maupun adapter manifest v1.
  4. `POST /api/v1/client/heartbeat` mengembalikan `204 No Content` dan memperbarui `last_seen_at`.
- Verifikasi: Integration test `manifest_v2.test.ts` dan regresi penuh `manifest.test.ts`.

### TASK-11: Player 2.0: Slot Engine, Offset Jam, & Prefetch (Rilis 2.0)
- Tujuan: Memperbarui `apps/player` ke v2.0.0 untuk polling manifest v2, menyinkronkan offset jam lokal terhadap `server_time`, melakukan prefetch media seluruh playlist di window, dan mengganti tayangan tepat pada batas slot.
- Sumber: FR-13; FEATURES §5.2. DEC: DEC-025.
- Dependensi: TASK-10.
- Acceptance Criteria:
  1. Player menghitung dan menyimpan `clockOffsetMs` dari `server_time` sehingga transisi slot tetap akurat saat offline.
  2. Seluruh media unik di kamus `playlists` diunduh ke Cache API dengan verifikasi SHA-256; berkas di luar window dibersihkan oleh GC.
  3. Evaluator slot 1 detik melakukan pergantian playlist saat `schedule_id`/`playlist_id`/`source` berubah dan menampilkan layar standby pada slot `STANDBY`.
- Verifikasi: Build `@sinkro/player` tanpa error TypeScript dan verifikasi alur slot & offline cache.

### TASK-12: Auto-Update Player + Badge Versi di Dashboard (Rilis 2.0)
- Tujuan: Mengaktifkan mekanisme reload otomatis player saat versi tertinggal dari `MIN_PLAYER_VERSION` dengan proteksi anti reload-loop, mengatur header `no-cache` pada `index.html` player, dan menampilkan chip grup serta badge `PERLU UPDATE` di halaman Status TV.
- Sumber: FR-14; API §4.3; FEATURES §5.2, §9. DEC: DEC-034.
- Dependensi: TASK-11.
- Acceptance Criteria:
  1. `compareSemver` dan `isPlayerOutdated` menangani perbandingan semver secara akurat dan aman terhadap input tidak valid.
  2. Player yang lebih tua dari `min_player_version` melakukan reload pada batas pergantian item dan menahan reload ulang minimal 10 menit untuk versi target yang sama (`sinkro_reload_guard`).
  3. `GET /api/v1/admin/clients` menyertakan `groups` dan `needs_update`; halaman Status TV menampilkan chip grup, versi aktual, dan badge `⚠ PERLU UPDATE`.
- Verifikasi: Unit test `version.ts`, integration test `clients`, dan build `@sinkro/web`.

### TASK-13: Skema `ScheduleType` + Mesin Ekspansi WIB & Simulator Shared (Rilis 2.1)
- Tujuan: Menambahkan enum `ScheduleType` (`ONCE`, `WEEKLY`) beserta kolom pola mingguan pada tabel `schedule`, dan membangun fungsi murni ekspansi WIB, simulasi alasan kalah kandidat, serta pembangun blok timeline mingguan di `@sinkro/shared`.
- Sumber: FR-15, FR-16; DATABASE §2.3; FEATURES §3.2. DEC: DEC-024, DEC-035, DEC-036, DEC-037.
- Dependensi: TASK-12.
- Acceptance Criteria:
  1. Migrasi Prisma `20261203000000_v2_1_recurring_schedules` bersifat aditif; seluruh jadwal lama otomatis bertipe `ONCE`.
  2. Validasi Zod menolak jadwal `WEEKLY` lintas tengah malam (`daily_end_time <= daily_start_time`), menerima `daily_end_time = "24:00"`, dan memvalidasi `valid_until >= valid_from`.
  3. `expandSchedulesToWindow` mengekspansi jadwal `WEEKLY` secara deterministik dalam zona WIB dan memakai `occurrence.startAt` untuk tie-break ke-3 terhadap jadwal `ONCE`.
  4. `simulateBroadcastAt` dan `buildWeekScheduleSlots` mencatat jadwal pemenang serta kandidat yang tertimpa beserta alasan kalahnya.
- Verifikasi: Unit test `recurrence.test.ts` lulus 100%.

### TASK-14: API Jadwal `ONCE`/`WEEKLY`, Manifest Berulang, `/timeline`, & `/preview` (Rilis 2.1)
- Tujuan: Memperluas endpoint `/api/v1/admin/schedules` untuk CRUD & konversi dua arah `ONCE` <-> `WEEKLY`, mengintegrasikan ekspansi `WEEKLY` ke `manifestBuilder` (manifest v2 & adapter v1), serta menyediakan `GET /timeline` dan `GET /preview`.
- Sumber: FR-15, FR-16; API §4.8. DEC: DEC-024, DEC-032, DEC-035 s/d DEC-039.
- Dependensi: TASK-13.
- Acceptance Criteria:
  1. `POST` dan `PATCH /api/v1/admin/schedules` menyimpan jadwal `ONCE` & `WEEKLY` serta membersihkan kolom jenis lama saat jenis diubah.
  2. `GET /api/v2/client/manifest` mengirimkan slot hasil ekspansi `WEEKLY` pada jendela 48 jam dengan hash yang tetap stabil antar-polling.
  3. `GET /api/v1/admin/schedules/timeline` mengembalikan blok 7 hari (`Senin..Minggu`) beserta daftar `overridden` untuk perspektif Global maupun Grup TV.
  4. `GET /api/v1/admin/schedules/preview` mengembalikan hasil simulasi lengkap untuk target `client_id`, `group_id`, maupun Global.
- Verifikasi: Integration test `schedules_v2_1.test.ts` + seluruh suite regresi V1/2.0 lulus.

### TASK-15: UI Modal Buat/Edit Jadwal (`ONCE` & `WEEKLY`) + Simulator Tayangan (Rilis 2.1)
- Tujuan: Membangun modal terpadu Buat/Edit Jadwal yang mendukung pola mingguan (termasuk pintasan hari dan opsi `24:00`) serta panel Simulator Tayangan TV di halaman `/schedules`.
- Sumber: FR-15, FR-16; DESIGN §14. DEC: DEC-024, DEC-032, DEC-035, DEC-036, DEC-039.
- Dependensi: TASK-14.
- Acceptance Criteria:
  1. Operator dapat membuat dan mengedit jadwal `ONCE` maupun `WEEKLY` dari tabel maupun timeline, termasuk mengubah jenis jadwal.
  2. Panel Simulator mendukung pilihan TV, Grup TV, atau Global serta waktu WIB bebas/pintasan, menampilkan playlist + media pemenang dan alasan kalah kandidat lain.
- Verifikasi: Build produksi `@sinkro/web` bersih dan pemeriksaan aksesibilitas/kontras WCAG AA.

### TASK-16: UI Timeline Mingguan per Grup/Global + Dialog Konflik Klik-untuk-Edit (Rilis 2.1)
- Tujuan: Menyediakan tampilan Timeline Mingguan kalender nyata (`Senin..Minggu`) di `/schedules` dengan indikator konflik `+N tertimpa`, dialog rincian klik-untuk-edit, dan mode responsif pemilih hari satu kolom pada layar kecil.
- Sumber: FR-16; DESIGN §14. DEC: DEC-032, DEC-038.
- Dependensi: TASK-15.
- Acceptance Criteria:
  1. Mode `Timeline Mingguan` menampilkan blok pemenang efektif sesuai minggu kalender nyata dan filter perspektif Grup/Global.
  2. Klik blok membuka dialog rincian yang memuat pemenang serta jadwal yang tertimpa beserta alasan kalahnya dan tombol `Edit Jadwal` yang membuka modal Edit.
  3. Pada lebar `<1024px`, timeline memakai pemilih hari satu kolom tanpa *horizontal overflow*.
- Verifikasi: Build produksi `@sinkro/web`, pemeriksaan browser/kode per kontrol (`R-35`), dan laporan Delivery Gate `antislop`.
