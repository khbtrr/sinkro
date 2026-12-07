# Keputusan Produk: Sinkro

Dokumen ini mencatat jawaban pengguna sesuai pilihan dan teks yang diberikan. Label `Dijawab` berarti opsi dipilih, bukan berarti semua detail dalam opsinya sudah ditentukan. Deskripsi opsi adalah konteks, bukan izin untuk mengarang nominal, SLA, atau kebijakan. Jika detail belum eksplisit, tandai `TBD` pada spesifikasi turunannya.

## DEC-001: Bagaimana metode sinkronisasi konten yang Anda inginkan antara server dan client?

**Status:** Dijawab

**Jawaban pengguna:** Auto Sync (Pull): Client secara berkala memeriksa server dan mengunduh konten baru jika tersedia (polling).

## DEC-002: Jenis konten apa saja yang perlu didukung oleh sistem?

**Status:** Dijawab

**Jawaban pengguna:** Semua Format (Video, Gambar, Teks, HTML): Mendukung berbagai format termasuk halaman web interaktif.

## DEC-003: Apakah Anda memerlukan fitur penjadwalan tayang konten?

**Status:** Dijawab

**Jawaban pengguna:** Ya, dengan penjadwalan: Admin dapat mengatur kapan konten mulai dan berhenti tayang secara otomatis.

## DEC-004: Bagaimana cara mengelola client (TV) yang terhubung?

**Status:** Dijawab

**Jawaban pengguna:** Auto-registrasi dengan kode unik: Client menampilkan kode unik yang dimasukkan admin untuk pairing.

## DEC-005: Bagaimana preferensi tampilan antarmuka admin (dashboard)?

**Status:** Dijawab

**Jawaban pengguna:** UI menggunakan style neo brutalism, tapi tetap mengutamakan UX penggunaan

## DEC-021: Bagaimana model penargetan konten per TV pada V2?

**Status:** Dijawab

**Jawaban pengguna:** Grup/tag many-to-many: satu TV bisa masuk beberapa grup, jadwal ditarget ke grup atau ke 'Semua TV'.

## DEC-022: Bagaimana aturan resolusi jika terjadi jadwal tumpang tindih (global vs grup)?

**Status:** Dijawab

**Jawaban pengguna:** Satu aturan deterministik: kumpulkan semua jadwal yang berlaku (global + semua grup TV), urutkan `priority DESC`, lalu spesifik (grup) mengalahkan global, lalu `start_at DESC`, lalu `created_at DESC`.

## DEC-023: Bagaimana perilaku playlist default (fallback) pada V2?

**Status:** Dijawab

**Jawaban pengguna:** Grup boleh punya playlist default sendiri (opsional); urutan fallback: default grup (prioritas grup tertinggi) lalu default global lalu layar standby.

## DEC-024: Seberapa kaya pola penjadwalan berulang yang dibutuhkan pada V2?

**Status:** Dijawab

**Jawaban pengguna:** Pola mingguan: pilih hari (Sen s/d Min) + jam mulai dan selesai harian, dalam rentang tanggal berlaku opsional.

## DEC-025: Bagaimana mekanisme transisi jadwal dan manifest pada V2?

**Status:** Dijawab

**Jawaban pengguna:** Manifest berisi timeline 24 s/d 48 jam ke depan (semua slot jadwal + konten di-prefetch); player memilih slot berdasarkan jam lokal yang disinkronkan dengan waktu server.

## DEC-026: Apakah V2 membutuhkan fitur pengumuman mendadak / Siaran Darurat?

**Status:** Dijawab

**Jawaban pengguna:** Ya: tombol 'Siaran Darurat' (teks/gambar fullscreen atau running text) ke grup atau semua TV, mengalahkan semua jadwal, dengan durasi atau stop manual; tetap memakai polling ringan 5 s/d 10 detik tanpa WebSocket.

## DEC-027: Bagaimana pembagian hak akses pengelolaan grup dan pengguna pada V2?

**Status:** Dijawab

**Jawaban pengguna:** Admin mengelola user dan role di dashboard (via Clerk API); Operator bisa dibatasi ke grup TV tertentu; Siaran Darurat boleh dilakukan oleh Admin maupun Operator.

## DEC-028: Apa saja yang dibatasi oleh scope grup pada Operator?

**Status:** Dijawab

**Jawaban pengguna:** Media dan playlist dipakai bersama (library global); scope hanya membatasi target jadwal, default grup, dan Siaran Darurat. Target 'Semua TV' khusus Admin.

## DEC-029: Bagaimana kepemilikan playlist diatur agar tidak terjadi efek samping lintas grup?

**Status:** Dijawab

**Jawaban pengguna:** Pemilik playlist adalah grup TV: semua operator yang punya scope ke grup itu bisa edit; playlist grup lain bersifat read-only tetapi bisa diduplikat lalu diedit; Admin bisa mengedit semua playlist.

## DEC-030: Fitur keandalan dan monitoring apa yang masuk ke V2?

**Status:** Dijawab

**Jawaban pengguna:** Status 'sedang tayang' aktual (player melaporkan item dan slot aktif di setiap heartbeat untuk ditampilkan di dashboard) serta alert saat TV offline melebihi N menit.

## DEC-031: Kanal notifikasi eksternal apa yang dipakai untuk alert TV offline?

**Status:** Dijawab

**Jawaban pengguna:** Telegram Bot ditambah indikator badge di dashboard.

## DEC-032: Alat bantu efisiensi operator apa yang masuk ke dashboard V2?

**Status:** Dijawab

**Jawaban pengguna:** Timeline mingguan per grup (visualisasi slot jadwal dan pemenang overlap secara read-only dengan klik untuk edit) serta fitur preview simulasi 'apa yang tayang di TV X pada waktu T'.

## DEC-033: Bagaimana strategi migrasi data dan kompatibilitas player dari V1 ke V2?

**Status:** Dijawab

**Jawaban pengguna:** Migrasi otomatis: jadwal V1 menjadi jadwal sekali-jalan bertarget 'Semua TV', default V1 menjadi default global, playlist V1 menjadi milik Admin; API manifest v2 baru disediakan dan manifest v1 tetap hidup sementara sampai semua player diperbarui.

## DEC-034: Bagaimana player TV menerima pembaruan versi aplikasi?

**Status:** Dijawab

**Jawaban pengguna:** Auto-update: respons polling menyertakan `min_player_version`; player yang lebih tua memuat ulang diri sendiri pada batas pergantian antar-item, dan versi tampil di dashboard.

## DEC-035: Bagaimana koeksistensi jadwal sekali-jalan (`ONCE`) dan berulang mingguan (`WEEKLY`) pada Rilis 2.1?

**Status:** Dijawab

**Jawaban pengguna:** Satu tabel `Schedule` dengan `schedule_type: "ONCE" | "WEEKLY"`; jadwal lama tetap `ONCE`, dan operator dapat memilih maupun mengubah jenis jadwal saat membuat atau mengedit.

## DEC-036: Bagaimana aturan jam harian, batas tengah malam, dan tanggal berlaku pada jadwal `WEEKLY`?

**Status:** Dijawab

**Jawaban pengguna:** Presisi menit `HH:mm` dalam WIB tanpa lintas tengah malam (`daily_end_time > daily_start_time`, mendukung hingga `24:00`); `valid_from` dan `valid_until` keduanya opsional berupa tanggal kalender WIB (`YYYY-MM-DD`) inklusif.

## DEC-037: Nilai `start_at` apa yang dipakai jadwal `WEEKLY` saat tie-break overlap terhadap jadwal `ONCE`?

**Status:** Dijawab

**Jawaban pengguna:** Memakai waktu mulai kemunculan pada hari kejadian (`occurrence.startAt`), lalu `created_at DESC`.

## DEC-038: Bagaimana penyajian Timeline Mingguan dan resolusi konflik visualnya?

**Status:** Dijawab

**Jawaban pengguna:** Tab tampilan di halaman `/schedules` berbasis minggu kalender nyata (`Senin s/d Minggu`) dengan filter perspektif `Semua TV (Global)` atau `Grup TV`; merender blok pemenang utuh dengan badge `+N tertimpa` dan dialog rincian berisi pemenang serta jadwal yang tertimpa untuk klik-untuk-edit (pemilih hari satu kolom pada layar kecil).

## DEC-039: Bagaimana cakupan Simulator Preview Tayangan di Rilis 2.1?

**Status:** Dijawab

**Jawaban pengguna:** Panel Simulator Tayangan di `/schedules` mendukung pilihan target `Perangkat TV`, `Grup TV`, atau `Semua TV (Global)` pada waktu WIB tertentu, menampilkan playlist pemenang beserta daftar medianya serta daftar kandidat jadwal yang kalah dan alasan kalahnya; `/schedules/active` dipertahankan sementara untuk kompatibilitas.
