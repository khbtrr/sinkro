# FEATURES.md: Sinkro

## 1. Ringkasan Modul Fitur

Sinkro dibagi menjadi lima modul fungsional yang memetakan langsung ke peran pengguna (PRD §3). Setiap modul memiliki user story, kriteria penerimaan, dan edge case yang dapat diuji. Referensi skema data dan kontrak API sengaja tidak diulang di sini — lihat `ARCHITECTURE.md` dan `API.md`.

| Modul | Aktor Utama | DEC Terkait |
|:---|:---|:---|
| F1 — Manajemen Media | Operator, Admin | DEC-002 |
| F2 — Playlist & Penjadwalan | Operator, Admin | DEC-003 |
| F3 — Pairing & Registrasi Client | Admin, Client | DEC-004 |
| F4 — Auto Sync Pull | Client | DEC-001 |
| F5 — Monitoring & Audit | Admin, Operator | DEC-001, DEC-004 |

## 2. F1 — Manajemen Media

### 2.1 User Story
Sebagai **Operator**, saya ingin mengunggah berkas media (video, gambar, teks, HTML) ke server agar konten dapat ditayangkan di TV tanpa memindahkan flashdisk.

### 2.2 Spesifikasi Fungsional
- **FR-01** mendukung empat tipe konten (DEC-002): `VIDEO` (mp4), `IMAGE` (jpg/png), `TEXT` (teks terstruktur), dan `HTML` (bundel halaman interaktif).
- Setiap unggahan menghasilkan metadata: `id`, `type`, `filename`, `mime_type`, `size_bytes`, `sha256`, `storage_path`, `created_by`, `created_at`.
- Sistem menghitung `sha256` saat unggah; hash ini menjadi dasar deteksi perubahan pada F4.
- Validasi tipe berkas wajib dilakukan di server (bukan hanya ekstensi) sesuai NFR keamanan (PRD §5).
- HTML disimpan sebagai bundel dan **wajib dirender dalam sandbox iframe** di client untuk mitigasi XSS (PRD §8).

### 2.3 Kriteria Penerimaan
1. Unggah berkas valid → tersimpan di local filesystem, record tercipta, hash terhitung.
2. Unggah tipe tidak didukung → ditolak dengan pesan error jelas, tidak ada record tercipta.
3. Hapus media yang sedang dipakai playlist aktif → ditolak atau diberi peringatan `TBD` (lihat edge case).

### 2.4 Edge Case
- **Berkas duplikat** (hash sama): sistem menyimpan satu salinan; unggahan kedua merujuk record yang sama — kebijakan dedup `TBD`.
- **Berkas sangat besar**: batas ukuran maksimum per tipe `TBD`; unggahan melebihi batas ditolak.
- **Storage penuh** (PRD §8): unggahan gagal dengan pesan disk usage; alert `TBD`.

## 3. F2 — Playlist & Penjadwalan

### 3.1 User Story
Sebagai **Operator**, saya ingin menyusun playlist berurutan dan menjadwalkannya agar TV menayangkan konten yang tepat secara otomatis pada rentang waktu tertentu (DEC-003).

### 3.2 Spesifikasi Fungsional
- **FR-02** Playlist berisi urutan media dengan `duration_seconds` per item dan `order_index`.
- **FR-03** Schedule terdiri dari: `playlist_id`, `start_at`, `end_at`, `priority`, `is_active`.
- Penentuan jadwal aktif saat client meminta manifest: pilih schedule `is_active = true` di mana `start_at <= now < end_at`, urut `priority DESC`, ambil satu teratas.
- Bila tidak ada jadwal aktif → client memutar **konten default** (FR-08).
- Zona waktu server dan client disepakati `TBD` (disarankan UTC di DB, render lokal).

### 3.3 Kriteria Penerimaan
1. Membuat schedule valid → tayang otomatis pada `start_at` dan berhenti pada `end_at` tanpa intervensi.
2. Dua schedule overlap → yang berprioritas lebih tinggi menang; tie-break `TBD`.
3. Schedule tanpa playlist valid → ditolak validasi.

### 3.4 Edge Case
- **Client offline saat pergantian jadwal**: memakai cache konten terakhir + retry backoff (PRD §8).
- **Jadwal kosong/terhapus saat aktif**: fallback ke konten default.
- **Overlap penuh** antar schedule: hasil deterministik via `priority`, dokumentasi tie-break `TBD`.

## 4. F3 — Pairing & Registrasi Client

### 4.1 User Story
Sebagai **Admin**, saya ingin mem-pairing TV baru dengan memasukkan kode unik yang ditampilkan TV agar hanya perangkat sah yang menerima konten (DEC-004).

### 4.2 Spesifikasi Fungsional
- **FR-06** Client boot pertama → registrasi ke server, status `PENDING`, menampilkan **kode 6 digit**.
- **FR-05** Admin memasukkan kode → approve → client menerima token per-device dan berstatus `ACTIVE`.
- **FR-09** Admin dapat unpair/revoke → client kehilangan token, kembali ke `PENDING`.
- Kode pairing memiliki masa berlaku `TBD` dan rate-limit percobaan (PRD §8).

### 4.3 Kriteria Penerimaan
1. Client baru tampil kode 6 digit & status `PENDING` di dashboard.
2. Admin memasukkan kode valid → client `ACTIVE` dan dapat pull manifest.
3. Kode salah/kedaluwarsa → ditolak; percobaan berlebih di-rate-limit.
4. Revoke → request manifest client berikutnya ditolak (401).

### 4.4 Edge Case
- **Kode ditebak** (PRD §8): rate-limit + expiry `TBD`.
- **Pairing ganda** kode sama: hanya satu approve berhasil; sisanya ditolak.
- **Client hilang koneksi saat approve**: status tetap `ACTIVE` di server; client menyelesaikan pairing pada polling berikutnya.

## 5. F4 — Auto Sync Pull

### 5.1 User Story
Sebagai **Client (TV)**, saya ingin memeriksa server secara berkala dan mengunduh hanya konten yang berubah agar tayangan selalu mutakhir tanpa intervensi manual (DEC-001).

### 5.2 Spesifikasi Fungsional
- **FR-07** Client polling manifest tiap interval (default **`TBD`**, usulan 60s) dan mengunduh berkas yang `sha256`-nya berbeda dari versi lokal.
- Manifest mengembalikan daftar item aktif beserta hash; client membandingkan dengan cache lokal.
- Unduh berkas via endpoint streaming; client menyimpan ke penyimpanan lokalnya.
- **FR-08** Bila manifest kosong → putar konten default.

### 5.3 Kriteria Penerimaan
1. Konten baru dijadwalkan → client mengunduh pada siklus polling berikutnya (efektif ≤ 2× interval, PRD §5).
2. Hash sama → tidak ada unduhan ulang (hemat bandwidth).
3. Unduhan gagal → retry backoff; status sync gagal tercatat (F5).

### 5.4 Edge Case
- **Putus jaringan saat unduh**: resume/retry `TBD`; integritas diverifikasi via `sha256`.
- **Storage client penuh**: unduhan dibatalkan, konten lama dipertahankan, error dilaporkan.

## 6. F5 — Monitoring & Audit

### 6.1 User Story
Sebagai **Admin/Operator**, saya ingin melihat status tiap TV dan riwayat aktivitas agar dapat mendiagnosis masalah tayangan.

### 6.2 Spesifikasi Fungsional
- **FR-04** Dashboard menampilkan per client: `ONLINE/OFFLINE`, versi konten terakhir (`sha256`/manifest version), dan `last_sync_at`.
- Status `ONLINE` ditentukan dari `last_seen_at` dalam ambang `TBD`.
- **FR-10** Audit log mencatat: unggah media, perubahan jadwal, pairing/revoke, dan sync gagal.

### 6.3 Kriteria Penerimaan
1. Client berhenti polling melewati ambang → berubah `OFFLINE`.
2. Setiap aksi kritikal (upload, schedule, pairing) menghasilkan entri audit.
3. Sync gagal tercatat dengan alasan (timeout, hash mismatch, storage).

### 6.4 Edge Case
- **Ambang OFFLINE** belum ditetapkan → `TBD` (usulan = 3× interval polling).
- **Audit volume tinggi**: retensi log `TBD`.

## 7. Matriks Otorisasi Fitur

Konsisten dengan PRD §3. Aksi di luar matriks ditolak (403).

| Fitur | Admin | Operator | Client |
|:---|:---|:---|:---|
| F1 Upload/hapus media | ✅ | ✅ | ❌ |
| F2 Buat jadwal | ✅ | ✅ | ❌ |
| F3 Pairing/unpair | ✅ | ❌ | ❌ |
| F4 Pull manifest & unduh | ❌ | ❌ | ✅ |
| F5 Lihat status & audit | ✅ | ✅ | ❌ |

## 8. UI/UX — Neo Brutalism (DEC-005)

- Gaya visual neo brutalism: border tebal, bayangan keras tanpa blur, tipografi tegas, warna kontras tinggi (palet `TBD`).
- Prioritas UX: alur unggah → playlist → jadwal dibuat ≤ 3 langkah; status client terlihat di halaman utama.
- Aksesibilitas: kontras WCAG AA, fokus keyboard terlihat, label form eksplisit (PRD §5).
- Responsif untuk desktop operator; tampilan client bersifat kiosk non-interaktif.

## 9. Catatan Nilai TBD

Nilai berikut belum ditetapkan oleh pengguna dan **tidak boleh** dianggap final: interval polling default, masa berlaku kode pairing, ambang status `OFFLINE`, batas ukuran berkas, kebijakan dedup, tie-break prioritas schedule, zona waktu, dan retensi audit. Semua ditandai `TBD` hingga dikonfirmasi.