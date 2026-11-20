# DESIGN.md: Sinkro

## 1. Design Read (Evidence-Based)

- **Product:** Sinkro — Digital Signage CMS internal on-premise. Konten TV meja piket dipusatkan di server; client auto-sync pull (DEC-001).
- **Target Audience:** Operator Piket (upload & jadwal), Admin (pairing, user, audit), Client TV (konsumen non-interaktif).
- **Product Type:** Dashboard.
- **Primary User Goal:** Mengubah tayangan TV dari dashboard tanpa menyentuh perangkat fisik, dengan jadwal tayang otomatis (DEC-003).
- **User Roles & Workflows:**
  - Operator → Upload media (FR-01) → Susun Playlist (FR-02) → Buat Schedule (FR-03) → Pantau status client (FR-04).
  - Admin → Approve pairing via kode 6 digit (FR-05, DEC-004) → Unpair/revoke (FR-09) → Audit log (FR-10).
  - Client TV → Tampilkan kode pairing → Polling manifest (FR-07) → Putar playlist (FR-08).
- **Brand / Aesthetic Direction:** **Neo brutalism utilitarian** (DEC-005) — border tebal hitam, blok warna solid, tipografi tegas, tanpa gradien dekoratif. UX-first: hierarki jelas, target klik besar, status terbaca dari jarak.
- **Key Personality Traits:** Tegas, Fungsional, Jujur.

## 2. Design Dials

| Dial | Nilai | Rasional |
|:---|:---|:---|
| DESIGN_VARIANCE | 3 | Dashboard data-heavy; konsistensi layout antar-halaman menurunkan beban kognitif operator piket. Neo brutalism diekspresikan lewat border & warna, bukan layout acak. |
| MOTION_INTENSITY | 2 | Operator butuh kecepatan tugas, bukan animasi. Motion hanya untuk feedback (hover, focus, toast). |
| VISUAL_DENSITY | 7 | Grid media, tabel jadwal, dan status client butuh kepadatan data tanpa scroll berlebih. |

## 3. Visual Identity & Product-Type Adaptation

Sinkro adalah dashboard operasional, sehingga prioritas: **scanning cepat, status jelas, aksi dominan tunggal per viewport**. Neo brutalism diadaptasi secara disiplin: border `2px solid` hitam pekat, `box-shadow` offset keras (bukan blur), sudut `0px` (bukan rounded), blok warna solid untuk status. Tidak ada gradient, frosted glass, atau drop shadow lembut. Distinctiveness datang dari **kontras tipografi + grid hairline**, bukan ornamen.

## 4. Semantic Color System

```css
:root {
  --color-primary: #111111;   /* hitam tinta */
  --color-secondary: #F5F0E8; /* krem kertas */
  --color-accent: #FF5C00;    /* oranye sinyal — CTA & active */
  --color-success: #1F9D55;
  --color-warning: #E0A800;
  --color-danger: #D7263D;
  --color-bg: #F5F0E8;
  --color-surface: #FFFFFF;
  --color-fg: #111111;
  --color-muted: #5C5C5C;
  --color-border: #111111;
}
```

**Aturan pakai:** Neutral (bg/surface/fg/muted) = 90% UI. `--color-accent` HANYA untuk primary CTA, state aktif nav, dan indikator sync berjalan. `--color-success/warning/danger` HANYA untuk badge status client (`ONLINE`/`PENDING`/`OFFLINE`) dan alert. **Dilarang** gradient neon biru/ungu sebagai penanda "tech".

## 5. Typography & Type Scale

- **Primary:** `Space Grotesk` (heading & UI) — geometris tegas, cocok neo brutalism, terbaca di heading besar.
- **Data/Mono:** `JetBrains Mono` — untuk kode pairing 6 digit, hash konten, timestamp sync, ID client.
- **Body:** `IBM Plex Sans` — netral, terbaca panjang, kontras baik pada krem.

```html
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=IBM+Plex+Sans:wght@400;500&family=JetBrains+Mono:wght@500&display=swap" rel="stylesheet">
```

| Level | Size | Weight | Line-H | Tracking | Rasional |
|:---|:---|:---|:---|:---|:---|
| h1 | 2.25rem | 700 | 1.1 | -0.02em | Judul halaman, tegas |
| h2 | 1.5rem | 700 | 1.2 | -0.01em | Section header |
| h3 | 1.125rem | 500 | 1.3 | 0 | Subsection/card title |
| body | 0.9375rem | 400 | 1.5 | 0 | Konten standar |
| caption | 0.75rem | 500 | 1.4 | 0.04em | Label status, metadata |
| mono | 0.875rem | 500 | 1.4 | 0.02em | Kode pairing, hash, timestamp |

## 6. Layout Strategy & Anti-Repetition Rules

- **Master/Detail:** Daftar Media (kiri) + Preview & metadata (kanan) — bukan grid kartu berulang.
- **Split-pane workspace:** Playlist builder — daftar media tersedia (kiri) + urutan playlist draggable (kanan).
- **Data table:** Schedule & Client list — tabel padat dengan kolom status, bukan kartu.
- **Calendar/Timeline:** Tampilan jadwal mingguan (Schedule) sebagai timeline horizontal.
- **Form layout:** Upload media & pairing — form kolom tunggal lebar terbatas (max 640px), bukan centered hero.

**Grid & Spacing:** Base unit `4px`. Gutter `16px`/`24px`. Container max-width `1280px`. Kolom grid 12-col pada desktop, 4-col tablet, 1-col mobile.

## 7. Anti-AI-Slop Rules

| Avoid | Prefer |
|:---|:---|
| Grid 3 kartu fitur generik | Tabel data / master-detail / timeline |
| Semua section dibungkus kartu rounded | Pemisah hairline `1px` + whitespace |
| Gradient ungu/biru & mesh blob | Flat neutral + aksen oranye tunggal |
| Ikon dekoratif & badge abstrak | Label status teks + ikon fungsional (Lucide) |
| Animasi layout-heavy | Transition `opacity`/`transform` ≤150ms untuk feedback |

## 8. Card & Container Discipline

- **Card DIIZINKAN:** item media draggable di playlist, widget status client (ONLINE/OFFLINE), preview media.
- **Card DILARANG:** section teks standar, baris tabel, form field, heading section.
- **Larangan:** card di dalam card (Card→Card→Card) — gunakan border hairline atau pemisah tipografis.

## 9. Component Rules & Action Hierarchy

- **Primary:** solid `--color-accent` + border hitam 2px + teks hitam — satu per viewport (mis. "Simpan Jadwal").
- **Secondary:** surface putih + border hitam 2px + teks hitam (mis. "Batal").
- **Tertiary:** teks/link underline (mis. "Lihat audit log").
- **State:** Hover = offset shadow bergeser 2px; Focus = ring `2px` accent + offset `2px`; Disabled = `opacity 0.5` + `cursor:not-allowed`; Selected = background accent + teks putih. Kontras semua state ≥ WCAG AA.

## 10. Behavioral Responsive Design

| Breakpoint | Perilaku |
|:---|:---|
| Desktop ≥1024px | Top nav horizontal; master-detail dua kolom; tabel penuh |
| Tablet 768–1023px | Nav collapse ke ikon; master-detail → stack vertikal; tabel sembunyikan kolom sekunder (hash, ID) |
| Mobile <768px | Top nav → bottom bar; tabel → list kartu; playlist builder jadi tab (Media / Playlist); pairing code full-width |

## 11. States

- **Loading:** Skeleton sesuai bentuk (baris tabel 40px, tile media rasio asli) — bukan spinner generik.
- **Empty:** "Belum ada media. Unggah konten pertama Anda." + tombol Primary "Unggah Media". Client list kosong: "Belum ada TV ter-pairing. Masukkan kode 6 digit dari layar TV."
- **Error:** Alert blok border `--color-danger` dengan pesan spesifik (mis. "Sync gagal: hash mismatch") + tombol "Coba Lagi".

## 12. Accessibility (WCAG 2.1 AA)

- Keyboard: semua interaktif fokusable; focus ring `2px` offset `2px` terlihat.
- ARIA: `role="status"` untuk badge client, `aria-live="polite"` untuk toast sync, `aria-label` pada tombol ikon.
- Touch target min `44×44px`.
- Status TIDAK boleh hanya warna — selalu teks + ikon (mis. `● ONLINE`).

## 13. Design Rationale

Neo brutalism (DEC-005) dipilih karena operator piket butuh UI yang **terbaca instan** dari jarak meja dan tidak ambigu: border tebal + blok warna membuat status client dan CTA utama menonjol tanpa dekorasi. Density 7 mendukung scanning tabel jadwal & grid media (FR-02, FR-04). Motion rendah menjaga kecepatan tugas (FR-01→FR-03). Mono font pada kode pairing (FR-05, DEC-004) mencegah salah baca 6 digit.

## 14. NO Invented Design Content Rule

Dilarang membuat testimonial palsu, logo klien fiktif, screenshot abstrak, atau statistik karangan. Semua konten berasal dari scope PRD atau mock data yang diturunkan dari fitur (media contoh, playlist contoh, client contoh). Nilai TBD (interval polling, masa berlaku kode) ditampilkan sebagai `TBD`, bukan angka karangan.

## 15. Design Pre-Flight Checklist

- [ ] Design is derived from PRD/project context.
- [ ] Design Read is specific.
- [ ] Design dials are intentional.
- [ ] Visual direction is justified.
- [ ] Color hierarchy is intentional.
- [ ] Typography is intentional.
- [ ] Cards are not overused.
- [ ] Layouts are not repetitive.
- [ ] No generic AI aesthetic was introduced without justification.
- [ ] Motion has a purpose.
- [ ] Responsive behavior is defined.
- [ ] Loading states are defined where relevant.
- [ ] Empty states are defined where relevant.
- [ ] Error states are defined where relevant.
- [ ] Accessibility is defined.
- [ ] No fake content was invented.
- [ ] Design feels specific to the product.
- [ ] A coding agent can implement the design without inventing major visual decisions.
- [ ] Design System is cohesive and reusable.