# Keputusan Produk: Sinkro

Dokumen ini mencatat jawaban pengguna sesuai pilihan dan teks yang diberikan. Label `Dijawab` berarti opsi dipilih, bukan berarti semua detail dalam opsinya sudah ditentukan. Deskripsi opsi adalah konteks, bukan izin untuk mengarang nominal, SLA, atau kebijakan. Jika detail belum eksplisit, tandai `TBD` pada spesifikasi turunannya.

## DEC-001 — Bagaimana metode sinkronisasi konten yang Anda inginkan antara server dan client?

**Status:** Dijawab

**Jawaban pengguna:** Auto Sync (Pull): Client secara berkala memeriksa server dan mengunduh konten baru jika tersedia (polling).

## DEC-002 — Jenis konten apa saja yang perlu didukung oleh sistem?

**Status:** Dijawab

**Jawaban pengguna:** Semua Format (Video, Gambar, Teks, HTML): Mendukung berbagai format termasuk halaman web interaktif.

## DEC-003 — Apakah Anda memerlukan fitur penjadwalan tayang konten?

**Status:** Dijawab

**Jawaban pengguna:** Ya, dengan penjadwalan: Admin dapat mengatur kapan konten mulai dan berhenti tayang secara otomatis.

## DEC-004 — Bagaimana cara mengelola client (TV) yang terhubung?

**Status:** Dijawab

**Jawaban pengguna:** Auto-registrasi dengan kode unik: Client menampilkan kode unik yang dimasukkan admin untuk pairing.

## DEC-005 — Bagaimana preferensi tampilan antarmuka admin (dashboard)?

**Status:** Dijawab

**Jawaban pengguna:** UI menggunakan style neo brutalism, tapi tetap mengutamakan UX penggunaan
