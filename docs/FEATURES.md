# FEATURES.md: Sinkro

## 1. Ringkasan Modul Fitur

Sinkro dibagi menjadi lima modul fungsional yang memetakan langsung ke peran pengguna (PRD §3). Setiap modul memiliki user story, kriteria penerimaan, dan edge case yang dapat diuji. Referensi skema data dan kontrak API merujuk ke `DATABASE.md` dan `API.md`.

| Modul | Aktor Utama | DEC Terkait |
|:---|:---|:---|
| F1: Manajemen Media | Operator, Admin | DEC-002, DEC-012, DEC-013, DEC-017, DEC-018 |
| F2: Playlist & Penjadwalan | Operator, Admin | DEC-003, DEC-014, DEC-015, DEC-016 |
| F3: Pairing & Registrasi Client | Admin, Client | DEC-004, DEC-009, DEC-011 |
| F4: Auto Sync Pull | Client | DEC-001, DEC-008, DEC-010, DEC-016 |
| F5: Monitoring & Audit | Admin, Operator | DEC-001, DEC-004, DEC-010, DEC-018 |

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
- FR-03: Jadwal (Schedule) terdiri dari: `name`, `playlist_id`, `start_at`, `end_at`, `priority`, `is_active`.
- Zona waktu: Waktu disimpan dalam format UTC di database, diterima dan ditampilkan dalam zona WIB (`Asia/Jakarta`) di dashboard (DEC-015).
- Batas waktu `end_at` bersifat opsional; jika kosong jadwal tayang terus hingga dinonaktifkan (DEC-015).
- Resolusi tumpang tindih jadwal aktif: saat client meminta manifest, server mengevaluasi jadwal dengan kriteria `is_active = true` dan `start_at <= now < (end_at OR infinity)`. Jika terdapat lebih dari satu jadwal, pemenang ditentukan berdasarkan `priority DESC`, lalu `start_at DESC`, lalu `created_at DESC` (DEC-015).
- Semua client TV menerima jadwal aktif yang sama untuk cakupan MVP (DEC-014).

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

## 5. F4: Auto Sync Pull

### 5.1 User Story
Sebagai Client (TV), saya ingin memeriksa server secara berkala dan mengunduh hanya konten yang berubah agar tayangan selalu mutakhir tanpa intervensi manual (DEC-001).

### 5.2 Spesifikasi Fungsional
- FR-07: Client melakukan polling ke endpoint manifest setiap 60 detik (default `POLL_INTERVAL_SECONDS`, DEC-010).
- Versi manifest berupa hash sha256 deterministik dari kombinasi jadwal aktif, versi playlist, dan urutan sha256 berkas (DEC-016).
- Client mengirimkan parameter `?since=<last_hash>`. Jika hash sama, server membalas respons ringan `{ "unchanged": true }`.
- Jika hash berbeda, client menerima daftar item, membandingkan `sha256` tiap item dengan Cache API lokal, dan mengunduh hanya berkas yang belum ada atau berbeda (DEC-008).
- Berkas diunduh via endpoint streaming dengan verifikasi integritas hash sha256 sebelum disimpan ke cache offline.
- Player Chromium kiosk memutar konten dari Cache API lokal secara berulang dan berpindah item sesuai durasi per konten.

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

## 7. Matriks Otorisasi Fitur

| Fitur | Admin | Operator | Client |
|:---|:---|:---|:---|
| F1: Upload & hapus media | Ya | Ya | Tidak |
| F2: Buat & ubah jadwal | Ya | Ya | Tidak |
| F3: Pairing & unpair client | Ya | Tidak | Tidak |
| F4: Pull manifest & unduh konten | Tidak | Tidak | Ya |
| F5: Lihat status & riwayat audit | Ya | Ya | Tidak |

## 8. UI/UX: Neo Brutalism (DEC-005, DEC-020)

- Gaya visual neo brutalism utilitarian: border 2px solid hitam tinta, bayangan offset keras 4px tanpa blur, tipografi tegas, latar krem kertas (#F5F0E8) dengan aksen oranye (#FF5C00).
- Menggunakan ikon Phosphor Bold yang selalu didampingi label teks penjelas.
- Wordmark teks SINKRO dalam kotak berborder 2px (tanpa logo gambar rekaan).
- Aksesibilitas WCAG AA: kontras teks teruji, indikator fokus keyboard terlihat jelas, touch target minimal 44x44px.
- Status koneksi client menggunakan teks dan simbol (misal `● ONLINE`), tidak mengandalkan warna semata.

## 9. Item Ditunda ke Fase Berikutnya (DEC-019)

Fitur berikut sengaja ditunda dan tidak termasuk dalam pengujian MVP:
- Tampilan timeline jadwal mingguan interaktif (menggunakan tabel jadwal padat di MVP).
- Fitur resume parsial saat unduhan putus (menggunakan retry utuh + validasi sha256 di MVP).
- Manajemen akun dan role user langsung di dashboard (role ADMIN/OPERATOR diatur via Clerk metadata di MVP).
- Penjadwalan berulang harian/mingguan dan penargetan grup TV (semua TV memutar jadwal global di MVP).
