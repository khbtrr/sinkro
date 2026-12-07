# DESIGN.md: Sinkro

## 1. Design Read (Evidence-Based)

- Product: Sinkro (Digital Signage CMS internal on-premise). Konten TV meja piket dipusatkan di server; client auto-sync pull (DEC-001).
- Target Audience: Operator Piket (upload & jadwal), Admin (pairing, user, audit), Client TV (konsumen non-interaktif).
- Product Type: Dashboard Operasional & Player Kiosk.
- Primary User Goal: Mengubah tayangan TV dari dashboard tanpa menyentuh perangkat fisik, dengan jadwal tayang otomatis (DEC-003).
- User Roles & Workflows:
  - Operator: Upload media (FR-01) -> Susun Playlist (FR-02) -> Buat Schedule (FR-03) -> Pantau status client (FR-04).
  - Admin: Approve pairing via kode 6 digit (FR-05, DEC-004) -> Unpair/revoke (FR-09) -> Audit log (FR-10).
  - Client TV: Tampilkan kode pairing -> Polling manifest (FR-07) -> Putar playlist (FR-08).
- Brand / Aesthetic Direction: Neo brutalism utilitarian (DEC-005, DEC-020). Border 2px solid hitam, latar krem kertas, aksen oranye tunggal, tipografi tegas, tanpa gradien dekoratif. Scanning cepat, status terbaca dari kejauhan meja piket.
- Key Personality Traits: Tegas, Fungsional, Jujur.

## 2. Design Dials

| Dial | Nilai | Rasional |
|:---|:---|:---|
| ENERGY | 2 (Balanced) | Neo brutalism tegas namun tetap berfokus pada kecepatan kerja operator piket (DEC-020). |
| RHYTHM | 2 (Consistent dengan variasi komposisi) | Komposisi disesuaikan kebutuhan isi per halaman: master-detail, split-pane builder, tabel padat, form 640px. |
| MOTION | 1 (Minimal / Utility) | Operator mengutamakan efisiensi. Motion dibatasi pada transisi hover/focus/toast <= 150ms. |

## 3. Visual Identity & Product-Type Adaptation

Sinkro adalah dashboard operasional piket, sehingga prioritas utama adalah scanning cepat, status jelas, dan satu aksi dominan per viewport.
- Border: `2px solid #111111` pekat di setiap kontainer dan tombol.
- Bayangan: offset keras 4px hitam tanpa blur (`box-shadow: 4px 4px 0px #111111`) yang bergeser ke 0px saat ditekan (active state), memberikan feedback fisik layaknya tombol perangkat piket.
- Sudut elemen: `0px` (persegi tegas, tanpa rounded pills) untuk memperkuat karakter utilitarian.
- Logo: Wordmark teks `SINKRO` menggunakan Space Grotesk 700 di dalam kotak border 2px (DEC-020). Tidak menggunakan logo grafis rekaan.

## 4. Semantic Color System

```css
:root {
  --color-primary: #111111;   /* hitam tinta */
  --color-secondary: #F5F0E8; /* krem kertas */
  --color-accent: #FF5C00;    /* oranye sinyal: CTA utama, status aktif nav, sync running */
  --color-success: #1F9D55;   /* status ONLINE */
  --color-warning: #E0A800;   /* status PENDING */
  --color-danger: #D7263D;    /* status OFFLINE & alert bahaya */
  --color-bg: #F5F0E8;
  --color-surface: #FFFFFF;
  --color-fg: #111111;
  --color-muted: #5C5C5C;
  --color-border: #111111;
}
```

Aturan pakai:
- Neutral (bg/surface/fg/muted) mengisi 90% antarmuka.
- `--color-accent` hanya untuk tombol utama (satu per viewport), link aktif nav, dan indikator proses sinkronisasi.
- Dilarang memakai gradien biru/ungu neon sebagai penanda teknologi.
- Dashboard menggunakan tema terang saja (krem kertas #F5F0E8) sesuai identitas kantor piket (DEC-020).
- Layar pairing TV menggunakan kontras tinggi (latar hitam dengan kotak kode krem) agar terbaca jelas dari jarak jauh.

## 5. Typography & Type Scale

- Primary (Heading & UI): `Space Grotesk` (geometris tegas, terbaca jelas di display besar).
- Data & Monospace: `JetBrains Mono` (untuk kode pairing 6 digit, hash konten sha256, timestamp sync, ID perangkat).
- Body: `IBM Plex Sans` (keterbacaan tinggi untuk label dan teks penjelasan).

```html
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=IBM+Plex+Sans:wght@400;500&family=JetBrains+Mono:wght@500&display=swap" rel="stylesheet">
```

| Level | Size | Weight | Line-H | Tracking | Rasional |
|:---|:---|:---|:---|:---|:---|
| h1 | 2.25rem | 700 | 1.1 | -0.02em | Judul halaman operasional |
| h2 | 1.5rem | 700 | 1.2 | -0.01em | Header section / panel |
| h3 | 1.125rem | 500 | 1.3 | 0 | Judul kartu atau modal |
| body | 0.9375rem | 400 | 1.5 | 0 | Teks label & deskripsi form |
| caption | 0.75rem | 500 | 1.4 | 0.04em | Label status, metadata |
| mono | 0.875rem | 500 | 1.4 | 0.02em | Kode pairing, hash, waktu sync |

## 6. Layout Strategy & Anti-Repetition Rules

- Master/Detail: Daftar Media (kiri) + Preview & metadata (kanan).
- Split-pane workspace: Playlist builder: daftar media tersedia (kiri) + urutan playlist draggable/reorderable (kanan).
- Data table: Halaman Jadwal & Daftar Client: tabel padat dengan kolom status, bukan deretan kartu identik.
- Form layout: Unggah media & input kode pairing: form kolom tunggal terpusat maksimal 640px.

Grid & Spacing: Base unit 4px. Container max-width 1280px.

## 7. Anti-AI-Slop Rules

| Hindari (Slop AI) | Gunakan (Sinkro Craft) |
|:---|:---|
| Bento-grid kartu dekoratif yang tidak fungsional | Master-detail dan tabel data padat |
| Sudut membulat pill-shaped pada seluruh elemen | Sudut tegas 0px dengan border solid 2px |
| Gradien ungu/biru & orbs glow | Palet kertas krem datar + aksen oranye sinyal |
| Kumpulan icon tipis generik tanpa konteks | Ikon Phosphor Bold fungsional + selalu disertai label teks |
| Animasi bounce/scale berlebih | Transisi state hover/focus ringan <= 150ms |
| Data statistik karangan (mis. 99.9% uptime palsu) | Angka riil dari server: sisa disk, waktu sync, jumlah client |

## 8. Card & Container Discipline

- Elemen yang diizinkan memakai kontainer card: item media dalam antrean playlist, widget preview media aktif, dan kotak kode pairing TV.
- Dilarang membuat card bertingkat di dalam card (nested cards). Gunakan pemisah hairline 1px atau whitespace struktural.

## 9. Hierarchy Komponen & Aksi

- Tombol Primary: background `--color-accent` + border hitam 2px + teks hitam + bayangan offset 4px. Maksimal satu tombol primary per viewport.
- Tombol Secondary: background surface putih + border hitam 2px + teks hitam.
- Tombol Danger: background `--color-danger` + border hitam 2px + teks putih (untuk aksi revoke dan hapus).
- State:
  - Hover: bayangan offset bergeser 2px.
  - Active: bayangan offset 0px (tombol tampak tertekan).
  - Focus: outline solid 2px `--color-accent` dengan offset 2px.
  - Disabled: opacity 0.5 dengan cursor not-allowed.

## 10. Responsive Behavior

| Breakpoint | Perilaku Layout |
|:---|:---|
| Desktop (>=1024px) | Navigasi atas horizontal; layout master-detail dua kolom; tabel penuh |
| Tablet (768px - 1023px) | Master-detail vertikal bertingkat; tabel menyembunyikan kolom hash panjang |
| Mobile (<768px) | Navigasi berpindah ke bottom bar; playlist builder menggunakan tab toggle (Media / Susunan); form pairing full-width |

## 11. UI States

- Loading: Skeleton persegi sesuai bentuk komponen (tinggi baris tabel 40px, tile media proporsional), bukan spinner berputar generik.
- Empty State:
  - Media: "Belum ada media tersimpan. Unggah berkas media pertama Anda." disertai tombol "Unggah Media".
  - Playlist: "Belum ada playlist dibuat. Klik tombol di atas untuk membuat playlist baru."
  - Client TV: "Belum ada TV terhubung. Masukkan kode 6 digit dari layar TV untuk melakukan pairing."
- Error State: Alert kotak border `--color-danger` berlatar belakang kontras dengan penjelasan kesalahan spesifik dan opsi coba lagi.

## 12. Aksesibilitas (WCAG 2.1 AA)

- Seluruh aksi tombol dan navigasi dapat dioperasikan penuh melalui keyboard (Tab, Shift+Tab, Enter, Escape).
- Indikator fokus selalu tampak jelas.
- Status koneksi selalu memadukan teks dan ikon (contoh: `● ONLINE`, `○ OFFLINE`, `◌ PENDING`), tidak pernah hanya mengandalkan warna.
- Touch target minimal 44x44px pada layar sentuh.

## 13. Catatan Keputusan Visual Rilis 2.0 (R-31)

- **Palet & Kontras Status**: Badge `● ONLINE` memakai teks `#111111` di atas `#1F9D55` (rasio 5.41:1) dan badge `⚠ PERLU UPDATE` memakai `#111111` di atas `--color-warning` `#E0A800` (rasio 8.79:1) agar memenuhi WCAG AA >= 4.5:1 sekaligus terbaca instan dari meja piket.
- **Layout Halaman Grup TV (`/groups`)**: Menggunakan pola master-detail 4:8 di layar lebar (daftar grup di kiri, pengaturan dan checklist anggota di kanan) dengan tab switcher di layar mobile (`<768px`) supaya admin dapat memindai banyak grup sekaligus mengubah keanggotaan tanpa berpindah halaman.
- **Disiplin Tanpa Nested Card**: Daftar grup dan checklist anggota TV dipisahkan memakai garis tegas `divide-y` di dalam satu kontainer `.nb-box`, menghindari tumpukan bayangan bertingkat yang mengaburkan hierarki.
- **Satu Aksen Utama per Viewport**: Ketika daftar grup sudah ada, tombol `+ Buat Grup Baru` memakai gaya sekunder putih dan hanya `Simpan Perubahan Grup` yang memakai aksen `--color-accent` `#FF5C00` agar fokus aksi utama tidak terbelah.
- **Navigasi Bawah Mobile**: Pada layar `<768px`, navigasi utama berpindah ke bilah bawah tetap (`min-h-[48px]`) dengan ruang `pb-24` pada konten utama sehingga seluruh menu dapat dijangkau ibu jari tanpa menutupi tombol simpan di bagian bawah form.

## 14. Catatan Keputusan Visual Rilis 2.1 (R-31)

- **Blok Pemenang Utuh di Timeline Mingguan**: Grid 7 kolom (`>=1024px`) merender satu blok utuh per segmen pemenang efektif disertai badge `+N tertimpa` (`#111111` pada `#E0A800`, rasio 8.79:1) alih-alih membelah kolom sempit menjadi pita paralel yang memotong teks judul jadwal.
- **Reflow Timeline Satu Kolom di Layar Sempit**: Pada lebar `<1024px`, Timeline Mingguan beralih ke pemilih hari `Sen..Min` (`min-h-[44px]`) dengan tampilan satu hari penuh di bawahnya agar bebas geser horizontal dan mudah dibaca di tablet/ponsel piket.
- **Hierarki Warna Blok Timeline**: Jadwal bertarget grup ditandai label `GRUP` berlatar `#FFFFFF` dan jadwal global berlatar `#F5F0E8` (keduanya berborder `2px solid #111111` dengan kontras teks >= 16.6:1), sedangkan warna sinyal `#FF5C00` tetap dicadangkan hanya untuk satu CTA utama (`+ Buat Jadwal Baru` / `Simpan Jadwal`).
- **Panel Simulator Kontekstual**: Menggantikan banner pasif satu arah dengan kontrol simulasi langsung di atas `/schedules` sehingga operator dapat menguji dampak perubahan prioritas dan membaca alasan kekalahan kandidat tanpa berpindah halaman.
