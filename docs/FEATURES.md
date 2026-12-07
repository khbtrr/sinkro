# FEATURES.md: Sinkro

## 1. Ringkasan Modul Fitur

Sinkro dibagi menjadi lima modul fungsional yang memetakan langsung ke peran pengguna (PRD §3). Setiap modul memiliki user story, kriteria penerimaan, dan edge case yang dapat diuji. Referensi skema data dan kontrak API merujuk ke `DATABASE.md` dan `API.md`.

| Modul | Aktor Utama | DEC Terkait |
|:---|:---|:---|
| F1: Manajemen Media | Operator, Admin | DEC-002, DEC-012, DEC-013, DEC-017, DEC-018 |
| F2: Playlist & Penjadwalan | Operator, Admin | DEC-003, DEC-014, DEC-015, DEC-016, DEC-021, DEC-022, DEC-023 |
| F3: Pairing & Registrasi Client | Admin, Client | DEC-004, DEC-009, DEC-011 |
| F4: Auto Sync Pull & Auto-Update | Client | DEC-001, DEC-008, DEC-010, DEC-016, DEC-025, DEC-033, DEC-034 |
| F5: Monitoring & Audit | Admin, Operator | DEC-001, DEC-004, DEC-010, DEC-018 |
| F6: Grup TV & Penargetan Konten (2.0) | Admin, Operator | DEC-021, DEC-022, DEC-023 |

## 2. F1: Manajemen Media

### 2.1 User Story
Sebagai Operator, saya ingin mengunggah berkas media (video, gambar, teks, HTML) ke server agar konten dapat ditayangkan di TV tanpa memindahkan flashdisk.

### 2.2 Spesifikasi Fungsional
- FR-01 mendukung empat tipe konten (DEC-002, DEC-012, DEC-013):
  - `VIDEO`: mp4, ukuran maksimal 500 MB.
  - `IMAGE`: jpg/png, ukuran maksimal 20 MB.
  - `TEXT`: judul + isi plain text multi-baris dibuat di dashboard, maksimal 64 KB.
  - `HTML`: bundel zip dengan `index.html` di root, ukuran zip maksimal 50 MB.
- Setiap unggahan menghasilkan metadata: `id`, `title`, `type`, `filename`, `mime_type`, `size_bytes`, `sha256`, `storage_path`, `bundle_path`, `text_content`, `created_by`, `created_at`.
- Sistem menghitung `sha256` saat berkas ditulis ke storage; hash ini menjadi kunci diff sync pada F4.
- Validasi tipe berkas wajib dilakukan di server menggunakan pemeriksaan magic bytes (`file-type`), bukan hanya ekstensi berkas.
- Bundel HTML diekstrak dengan proteksi zip-slip (mencegah path traversal `../`) dan wajib dirender dalam iframe sandbox (`sandbox="allow-scripts"` tanpa `allow-same-origin`) di player untuk mitigasi keamanan.

### 2.3 Kriteria Penerimaan
1. Unggah berkas valid menghasilkan HTTP 201, berkas tersimpan di local filesystem, metadata tercatat di database, dan hash sha256 terhitung akurat.
2. Unggah tipe tidak didukung atau isi tidak sesuai MIME menghasilkan HTTP 400 VALIDATION_ERROR tanpa ada record atau berkas tersisa.
3. Unggah melebihi batas ukuran per tipe menghasilkan HTTP 413 PAYLOAD_TOO_LARGE.
4. Unggah dengan sha256 yang sudah ada di database menghasilkan HTTP 409 CONFLICT dengan informasi media yang sudah ada (DEC-012).
5. Penghapusan media yang sedang tercantum di playlist mana pun ditolak dengan HTTP 409 CONFLICT disertai daftar nama playlist pemakainya (DEC-017).

### 2.4 Edge Case
- Berkas duplikat: server mengembalikan 409 dan tautan ke media yang sudah ada.
- Berkas sangat besar: ditolak pada stream middleware sebelum menghabiskan disk.
- Storage penuh: pemantauan sisa ruang disk aktif pada dashboard, menampilkan peringatan jika sisa ruang < 10% (DEC-018).

## 3. F2: Playlist & Penjadwalan

### 3.1 User Story
Sebagai Operator, saya ingin menyusun playlist berurutan dan menjadwalkannya agar TV menayangkan konten yang tepat secara otomatis pada rentang waktu tertentu (DEC-003).

### 3.2 Spesifikasi Fungsional
- FR-02: Playlist berisi urutan media dengan `position` dan `duration_sec` per item.
- Setiap perubahan item playlist menaikkan `version` playlist secara transaksional.
- Satu playlist dapat ditandai sebagai default (`is_default = true`) untuk ditayangkan saat tidak ada jadwal aktif (DEC-016).
- FR-03, FR-12 & FR-15: Jadwal (Schedule) memiliki dua jenis (`schedule_type`, DEC-035):
  - `ONCE` (sekali-jalan): memakai `start_at` (wajib, UTC) dan `end_at` (opsional, UTC).
  - `WEEKLY` (berulang mingguan, DEC-024, DEC-036): memakai `days_of_week` (`1=Senin .. 7=Minggu`), `daily_start_time` (`00:00..23:59` WIB), `daily_end_time` (`00:01..24:00` WIB, wajib `> daily_start_time` di hari WIB yang sama tanpa lintas tengah malam), serta masa berlaku kalender WIB opsional `valid_from` dan `valid_until` (`YYYY-MM-DD` inklusif).
- Zona waktu: Waktu disimpan secara presisi di database, diekspansi menggunakan aritmetika WIB (`Asia/Jakarta`, UTC+7), dan ditampilkan dalam WIB di dashboard (DEC-015, DEC-036).
- Penargetan jadwal: Jadwal dengan `target_all = true` berlaku untuk seluruh TV. Jadwal dengan `target_all = false` wajib memiliki minimal satu grup target dan hanya berlaku untuk TV yang menjadi anggota salah satu grup tersebut (DEC-021).
- Resolusi tumpang tindih jadwal aktif (DEC-022, DEC-037): jadwal `ONCE` dan kemunculan (`occurrence`) konkret jadwal `WEEKLY` dievaluasi bersama pada rentang waktu target. Jika terdapat lebih dari satu kandidat aktif, pemenang ditentukan berdasarkan:
  1. `priority DESC`
  2. Spesifisitas target: jadwal grup (`target_all = false`) mengalahkan jadwal global (`target_all = true`)
  3. `occurrence.start_at DESC` (waktu mulai kemunculan pada hari kejadian untuk `WEEKLY`, atau `start_at` untuk `ONCE`)
  4. `created_at DESC`
- FR-16 (Alat bantu evaluasi visual di `/schedules`, DEC-032, DEC-038, DEC-039):
  - **Timeline Mingguan**: memvisualisasikan blok pemenang efektif selama Senin s/d Minggu pada minggu kalender nyata untuk perspektif Global atau Grup TV tertentu, menandai konflik (`+N tertimpa`), dan menyediakan dialog rincian untuk mengedit jadwal pemenang maupun yang tertimpa.
  - **Simulator Preview Tayangan**: menyimulasikan hasil siaran pada TV, Grup TV, atau Global di titik waktu WIB mana pun beserta daftar kandidat jadwal yang kalah dan alasan kalahnya.
- Rantai fallback default saat tidak ada jadwal aktif pada slot waktu tersebut (DEC-023):
  1. Default playlist milik grup TV tempat client tergabung yang memiliki `default_playlist_id != null`, dipilih berdasarkan `group.priority DESC` lalu `group.name ASC` (`GROUP_DEFAULT`).
  2. Default playlist global (`playlist.is_default = true`, `GLOBAL_DEFAULT`).
  3. Layar standby jam informatif (`STANDBY`).

### 3.3 Kriteria Penerimaan
1. Pembuatan jadwal valid menghasilkan HTTP 201; tayang otomatis pada `start_at` dan berhenti pada `end_at` tanpa intervensi fisik.
2. Ketika dua jadwal saling bertumpukan, sistem secara deterministik memilih jadwal dengan prioritas tertinggi.
3. Pembuatan jadwal dengan `end_at <= start_at` ditolak dengan HTTP 400.
4. Pembuatan jadwal dengan `playlist_id` yang tidak ditemukan ditolak dengan HTTP 404.

### 3.4 Edge Case
- Client offline saat pergantian jadwal: client memutar cache konten terakhir sampai dapat terhubung kembali (PRD §8).
- Tidak ada jadwal aktif: client memutar playlist default (`is_default = true`); bila belum ada playlist default, player menampilkan layar standby informatif.

## 4. F3: Pairing & Registrasi Client

### 4.1 User Story
Sebagai Admin, saya ingin mem-pairing TV baru dengan memasukkan kode unik yang ditampilkan TV agar hanya perangkat sah yang menerima konten (DEC-004).

### 4.2 Spesifikasi Fungsional
- FR-06: Saat pertama kali boot atau setelah di-revoke, client mendaftar dengan mengirimkan `device_fingerprint` ke server. Client berstatus `PENDING` dan menampilkan kode 6 digit di layar TV.
- Kode pairing berlaku selama 10 menit (DEC-011) dan otomatis dirotasi oleh client saat kedaluwarsa.
- FR-05: Admin memasukkan kode 6 digit di dashboard. Server memvalidasi kode dan mengubah status client menjadi `APPROVED`.
- Player TV yang sedang polling endpoint status pairing menerima `device_token` satu kali dan menyimpannya di local storage perangkat (DEC-004, DEC-009).
- FR-09: Admin dapat melakukan revoke client sewaktu-waktu. Status berubah menjadi `REVOKED` dan `token_hash` dihapus.
- Client yang token-nya ditolak (HTTP 401) otomatis mereset token lokal, mendaftar ulang, dan menampilkan kode 6 digit baru (DEC-009).
- Proteksi brute force: endpoint approve dibatasi maksimal 5 percobaan salah per menit per admin, dan dikunci selama 15 menit jika terjadi 10 kegagalan berurutan (DEC-011).

### 4.3 Kriteria Penerimaan
1. Client baru menghasilkan kode 6 digit dan berstatus PENDING di dashboard.
2. Admin memasukkan kode valid, client berstatus APPROVED, dan player TV mulai dapat mengunduh manifest.
3. Percobaan kode salah atau kedaluwarsa ditolak dengan kode 404 atau 410.
4. Percobaan berulang di-rate limit dengan HTTP 429.
5. Client yang di-revoke menerima HTTP 401 pada polling berikutnya dan kembali menampilkan layar pairing kode baru.

## 5. F4: Auto Sync Pull & Auto-Update

### 5.1 User Story
Sebagai Client (TV), saya ingin menerima timeline jadwal 48 jam ke depan, melakukan prefetch seluruh konten di jendela waktu tersebut, berpindah tayangan tepat waktu memakai jam tersinkronisasi, dan memperbarui aplikasi player secara otomatis tanpa intervensi manual (DEC-001, DEC-025, DEC-034).

### 5.2 Spesifikasi Fungsional
- FR-07 & FR-13: Player 2.0 melakukan polling ke `GET /api/v2/client/manifest` setiap 60 detik (default `POLL_INTERVAL_SECONDS`, DEC-010) dengan menyertakan header `X-Player-Version`.
- Manifest v2 berisi jendela waktu lookahead (`MANIFEST_WINDOW_HOURS`, default 48 jam), daftar segmen `slots` (`from`, `to`, `source`, `schedule_id`, `playlist_id`), kamus `playlists` untuk seluruh playlist yang direferensikan di dalam window, `server_time`, dan `min_player_version` (DEC-025, DEC-034).
- Agar hash manifest stabil dan tidak berubah pada setiap siklus polling, batas awal slot pertama bernilai `from = null` dan batas akhir slot terakhir bernilai `to = null`. Versi manifest v2 dihitung sebagai hash SHA-256 deterministik dari representasi kanonik `slots` dan daftar `playlist_id:version:sha256[]` terurut.
- Client mengirimkan `?since=<last_hash>`. Jika hash sama, server membalas respons ringan `{ "unchanged": true, "manifest_version", "server_time", "min_player_version", "poll_interval_seconds" }`.
- Sinkronisasi jam lokal: Player menghitung offset `clockOffsetMs = Date.parse(server_time) - (t0 + t1) / 2` pada setiap polling dan menyimpannya ke `localStorage` sehingga evaluasi transisi slot tetap presisi meski jaringan terputus (DEC-025).
- Prefetch & Cache GC: Player mengunduh seluruh berkas media dari gabungan item semua playlist di `playlists` yang belum ada di Cache API, memverifikasi SHA-256, dan menghapus berkas cache lama yang tidak lagi direferensikan di jendela manifest.
- Evaluasi slot mandiri: Setiap 1 detik player memanggil `selectCurrentSlot(slots, nowWithOffset)` dan otomatis berpindah playlist tepat saat batas waktu `from`/`to` terlewati.
- Kompatibilitas V1 (DEC-033): Endpoint `GET /api/v1/client/manifest` tetap aktif sebagai adapter di atas timeline engine yang memilih slot saat ini (`now`) dan mengembalikan format V1 bagi TV yang belum diperbarui.
- Heartbeat: Endpoint `POST /api/v1/client/heartbeat` memvalidasi token perangkat, memperbarui `last_seen_at`, dan mengembalikan `204 No Content`.
- Auto-update player (FR-14, DEC-034): Jika versi player saat ini lebih rendah dari `min_player_version`, player menandai reload tertunda dan memanggil `location.reload()` tepat pada batas pergantian item berikutnya (tanpa memutus item yang sedang tayang). Guard `sinkro_reload_guard` menahan reload ulang selama minimal 10 menit untuk target versi yang sama guna mencegah reload loop apabila aset baru belum ter-deploy.

### 5.3 Kriteria Penerimaan
1. Konten baru yang dijadwalkan terunduh dan tayang pada siklus polling berikutnya (paling lambat 2x interval polling = 120 detik).
2. Item dengan sha256 yang sama tidak diunduh ulang.
3. Jika unduhan gagal, player melakukan retry backoff (5 detik, 15 detik, 60 detik) dan mencatat kegagalan ke server.

### 5.4 Edge Case
- Putus jaringan saat pengunduhan: unduhan diulang kembali dari awal pada siklus berikutnya, integritas dipastikan via sha256.
- Penyimpanan client terbatas: player memanggil `navigator.storage.persist()` saat inisialisasi untuk mencegah browser menghapus cache media secara sepihak.

## 6. F5: Monitoring & Audit

### 6.1 User Story
Sebagai Admin atau Operator, saya ingin melihat status tiap TV dan riwayat aktivitas sistem agar dapat memantau dan mendiagnosis kendala operasional.

### 6.2 Spesifikasi Fungsional
- FR-04: Dashboard menampilkan status seluruh perangkat client:
  - `ONLINE`: jika `last_seen_at` tercatat dalam rentang <= 180 detik terakhir (3x interval polling, DEC-010).
  - `OFFLINE`: jika `last_seen_at` > 180 detik atau client belum pernah sync.
  - Menampilkan versi manifest aktif, waktu sinkronisasi terakhir (`last_sync_at`), dan versi aplikasi player.
- FR-10: Audit log mencatat aktivitas sistem:
  - Unggah dan hapus media.
  - Perubahan playlist dan jadwal tayang.
  - Approval pairing dan revoke client.
  - Laporan kegagalan sinkronisasi dari client.
- Data audit log disimpan selama 180 hari dan dibersihkan berkala oleh scheduled task harian (DEC-018).

### 6.3 Kriteria Penerimaan
1. Perangkat yang berhenti melakukan request lebih dari 180 detik otomatis berstatus OFFLINE pada dashboard.
2. Setiap tindakan kritikal admin atau operator tersimpan di tabel audit log beserta identitas aktor dan payload perubahan.
3. Log audit dapat dilihat dan difilter pada menu audit di dashboard admin.

## 7. F6: Grup TV & Penargetan Konten (Rilis 2.0)

### 7.1 User Story
Sebagai Admin, saya ingin mengelompokkan perangkat TV ke dalam grup lokasi/fungsi (misal Lobi, Ruang Guru, Kantin) dengan playlist default masing-masing agar setiap kelompok TV dapat menerima jadwal dan tayangan cadangan yang sesuai (DEC-021, DEC-023).

### 7.2 Spesifikasi Fungsional
- FR-11: Grup TV (`ClientGroup`) memiliki atribut `name` (unik), `priority` (integer untuk tie-break default grup), dan `default_playlist_id` (opsional).
- Keanggotaan bersifat many-to-many (`ClientGroupMember`): satu TV dapat tergabung di beberapa grup sekaligus, dan satu grup dapat berisi banyak TV.
- Penggantian daftar anggota grup dilakukan secara transaksional melalui `PUT /api/v1/admin/groups/:id/members`.
- Penghapusan grup yang menjadi satu-satunya target pada sebuah jadwal ditolak dengan `HTTP 409 CONFLICT` disertai daftar nama jadwal yang memblokir (konsisten dengan pola proteksi hapus media pada DEC-017).
- Seluruh aksi buat, ubah, perbarui anggota, dan hapus grup dicatat ke `audit_log`.

### 7.3 Kriteria Penerimaan
1. Admin dapat membuat grup dengan nama unik, bobot prioritas, dan playlist default opsional; nama duplikat ditolak dengan HTTP 409.
2. Operator dapat membaca daftar grup (`GET /api/v1/admin/groups`), namun aksi mutasi grup oleh Operator ditolak dengan HTTP 403.
3. TV yang dimasukkan ke Grup A menerima slot jadwal bertarget Grup A pada manifest, sedangkan TV di luar Grup A tidak menerimanya.
4. Saat tidak ada jadwal aktif, TV yang tergabung di lebih dari satu grup dengan playlist default memutar default milik grup berprioritas tertinggi.
5. Menghapus grup yang menjadi target tunggal suatu jadwal menghasilkan HTTP 409 dengan daftar jadwal terkait.

## 8. Matriks Otorisasi Fitur

| Fitur | Admin | Operator | Client |
|:---|:---|:---|:---|
| F1: Upload & hapus media | Ya | Ya | Tidak |
| F2: Buat & ubah jadwal (global / per grup) | Ya | Ya | Tidak |
| F3: Pairing & unpair client | Ya | Tidak | Tidak |
| F4: Pull manifest v1/v2, heartbeat & unduh konten | Tidak | Tidak | Ya |
| F5: Lihat status, versi player & riwayat audit | Ya | Ya | Tidak |
| F6: Lihat daftar grup TV | Ya | Ya | Tidak |
| F6: Buat, ubah, kelola anggota & hapus grup TV | Ya | Tidak | Tidak |

## 9. UI/UX: Neo Brutalism (DEC-005, DEC-020)

- Gaya visual neo brutalism utilitarian: border 2px solid hitam tinta, bayangan offset keras 4px tanpa blur, tipografi tegas, latar krem kertas (#F5F0E8) dengan aksen oranye (#FF5C00).
- Menggunakan ikon Phosphor Bold yang selalu didampingi label teks penjelas.
- Wordmark teks SINKRO dalam kotak berborder 2px (tanpa logo gambar rekaan).
- Aksesibilitas WCAG AA: kontras teks teruji, indikator fokus keyboard terlihat jelas, touch target minimal 44x44px.
- Status koneksi dan pembaruan client menggunakan teks dan simbol (misal `● ONLINE`, `⚠ PERLU UPDATE`), tidak mengandalkan warna semata.

## 10. Roadmap Lanjutan & Backlog V3 (DEC-019, DEC-024 s/d DEC-032)

Dijadwalkan pada rilis V2 berikutnya:
- **Rilis 2.1**: Penjadwalan berulang pola mingguan (DEC-024), tampilan timeline mingguan read-only per grup, dan preview simulasi evaluator per TV (DEC-032).
- **Rilis 2.2**: Manajemen user & role via Clerk API di dashboard, pembatasan scope grup Operator, serta kepemilikan playlist per grup + duplikat (DEC-027, DEC-028, DEC-029).
- **Rilis 2.3**: Siaran Darurat override via polling ringan (DEC-026), status 'sedang tayang' real via heartbeat, dan alert TV offline via Telegram Bot (DEC-030, DEC-031).

Ditunda ke Backlog V3:
- Running text / ticker global permanen di atas playlist.
- Widget dinamis bawaan (jam analog/digital kustom, jadwal sholat, cuaca).
- Fitur resume parsial unduhan di player (HTTP Range retry).
- Screenshot berkala layar TV, proof-of-play + ekspor CSV, dan remote command penuh.
- Drag & drop pembuatan jadwal langsung di timeline, bulk upload multi-berkas, tag media, serta layout layar multi-zona.
