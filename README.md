# SINKRO

Sistem manajemen konten digital signage internal berbasis on-premise untuk menggantikan pembaruan tayangan TV meja piket lewat flashdisk. Operator mengatur media, playlist, grup perangkat, dan jadwal tayang dari satu dashboard web, sementara setiap layar TV menarik pembaruan sendiri melalui jaringan LAN.

## Cara Kerja

SINKRO berjalan di satu server lokal dalam jaringan yang sama dengan perangkat TV.

1. Saat pertama kali dibuka di browser mode kiosk, player TV mengirim sidik jari perangkat ke server dan menampilkan kode pairing 6 digit yang berlaku 10 menit.
2. Admin memasukkan kode 6 digit tersebut di dashboard. Server menerbitkan token khusus perangkat dalam bentuk hash SHA-256 dan mengarahkan TV ke mode pemutar.
3. Setiap 60 detik (dapat diatur lewat variabel lingkungan), player memanggil `GET /api/v2/client/manifest` sambil menyertakan waktu lokal dan versinya. Jika hash manifest tidak berubah, server hanya membalas status ringkas tanpa mengirim ulang daftar putar.
4. Player mengunduh seluruh berkas yang belum ada di Cache API browser, memverifikasi integritas SHA-256, dan tetap memutar tayangan serta berpindah slot sesuai jam server tersinkronisasi meskipun koneksi LAN terputus.

## Fitur yang Tersedia (v2.1)

- Unggah video MP4 (maksimal 500 MB), gambar JPG/PNG (maksimal 20 MB), bundel HTML ZIP (maksimal 50 MB, wajib memiliki `index.html` di root, diekstrak dengan proteksi zip-slip, dan dijalankan dalam iframe `sandbox="allow-scripts"`), serta teks pengumuman hingga 64 KB. Server memeriksa magic bytes berkas, menolak duplikat berdasarkan SHA-256, mencegah penghapusan media yang masih terpasang di playlist, dan memantau sisa ruang disk.
- Susun playlist berurutan beserta durasi tayang per item dengan pembaruan versi transaksional dan dukungan playlist default global.
- Kelompokkan TV ke beberapa grup sekaligus (many-to-many) dengan prioritas grup dan playlist default masing-masing. Jika tidak ada jadwal aktif, TV memutar default grup berprioritas tertinggi sebelum turun ke default global atau layar standby jam WIB.
- Buat jadwal spesifik tanggal (`ONCE`) atau rutin mingguan (`WEEKLY`, pilih hari Senin s/d Minggu dan jam mulai-selesai harian hingga `24:00` WIB tanpa lintas tengah malam, dengan tanggal berlaku opsional). Saat terjadi tumpang tindih, server memilih pemenang secara berurutan berdasarkan prioritas tertinggi, target grup mengalahkan global, waktu mulai kemunculan paling baru, lalu waktu pembuatan paling baru.
- Tinjau jadwal efektif Senin s/d Minggu melalui Timeline Mingguan per grup atau global beserta segmen konflik yang tertimpa, klik segmen untuk langsung mengedit jadwal terkait, dan uji hasil tayangan lewat Simulator Preview untuk TV, grup, atau global pada jam WIB mana pun lengkap dengan alasan mengapa kandidat lain kalah.
- Pantau status `ONLINE`/`OFFLINE` perangkat (ambang batas 180 detik), lihat versi player yang terpasang, picu pemuatan ulang otomatis player di batas pergantian item melalui `MIN_PLAYER_VERSION`, dan telusuri log audit sistem yang tersimpan selama 180 hari.

## Arsitektur & Struktur Monorepo

```text
sinkro/
├── apps/
│   ├── api/          # Backend REST API (Express 5, Prisma 6, PostgreSQL 16)
│   ├── web/          # Dashboard Admin & Operator (Next.js 15, React 19, Clerk, Tailwind v4)
│   └── player/       # Aplikasi pemutar kiosk TV (Vite 6, TypeScript, Cache API)
├── packages/
│   └── shared/       # Skema Zod, kalkulasi hash manifest, resolver timeline & ekspansi WIB
├── docker/
│   └── Caddyfile     # Reverse proxy single-origin (/api/*, /player/*, /*)
├── docs/             # Blueprint PRD, DECISIONS, DATABASE, API, FEATURES, DESIGN, TASKS
└── docker-compose.yml
```

## Prasyarat

- Node.js 22+
- pnpm 12+
- PostgreSQL 16 (atau Docker Compose untuk menjalankan seluruh layanan termasuk Caddy)

## Menjalankan Secara Lokal

1. Salin berkas konfigurasi lingkungan di root dan di `apps/api`:

   ```powershell
   Copy-Item .env.example .env
   Copy-Item .env.example apps/api/.env
   ```

   Sesuaikan `DATABASE_URL` serta kunci Clerk (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` dan `CLERK_SECRET_KEY`). Untuk pengembangan lokal tanpa Clerk, biarkan kunci contoh bawaan agar mode pengembangan lokal aktif.

2. Instal dependensi dan bangun paket bersama:

   ```powershell
   pnpm install
   pnpm --filter @sinkro/shared build
   ```

3. Terapkan migrasi database dan bangkitkan Prisma Client:

   ```powershell
   pnpm --filter @sinkro/api db:generate
   pnpm --filter @sinkro/api db:deploy
   ```

4. Jalankan mode pengembangan (Web di port `3000`, API di port `4000`, Player di port `5173`):

   ```powershell
   pnpm dev
   ```

## Menjalankan dengan Docker Compose

Konfigurasi di `docker-compose.yml` menjalankan PostgreSQL, API, Web, Player, dan Caddy di balik satu origin pada port `80`:

```powershell
docker compose up -d --build
```

Setelah layanan aktif, terapkan migrasi database di dalam kontainer API:

```powershell
docker compose exec api pnpm --filter @sinkro/api db:deploy
```

- Dashboard dapat diakses melalui `http://localhost/`.
- Layar TV player dapat diakses melalui `http://localhost/player/`.

## Variabel Lingkungan Utama

| Variabel | Default | Keterangan |
|:---|:---|:---|
| `DATABASE_URL` | `postgresql://sinkro:...@localhost:5432/sinkro_db?schema=public` | String koneksi PostgreSQL 16 |
| `PORT` | `4000` | Port server Express API |
| `MEDIA_STORAGE_PATH` | `./media-storage` | Direktori penyimpanan berkas media dan hasil ekstrak HTML |
| `POLL_INTERVAL_SECONDS` | `60` | Interval polling manifest oleh player TV (detik) |
| `MANIFEST_WINDOW_HOURS` | `48` | Jendela waktu lookahead timeline pada manifest v2 (jam) |
| `MIN_PLAYER_VERSION` | *(kosong)* | Versi semver minimal player; isi mis. `2.0.0` untuk mengaktifkan auto-reload player lama |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_test_sample` | Kunci publik Clerk untuk dashboard |
| `CLERK_SECRET_KEY` | `sk_test_sample` | Kunci rahasia Clerk untuk verifikasi sesi JWT di API |

## Pengujian & Build

Pastikan PostgreSQL berjalan sebelum menjalankan seluruh suite pengujian API (`89` pengujian pada `11` berkas test):

```powershell
pnpm --filter @sinkro/api test
pnpm build
```

## Dokumentasi Teknis

Rincian spesifikasi dan catatan keputusan pengembangan tersimpan di direktori `docs/`:

- [PRD.md](docs/PRD.md) - Batas produk, kebutuhan fungsional, dan target non-fungsional
- [DECISIONS.md](docs/DECISIONS.md) - Catatan keputusan desain V1 dan V2 (`DEC-001` s/d `DEC-039`)
- [FEATURES.md](docs/FEATURES.md) - Spesifikasi modul dan kriteria penerimaan
- [DATABASE.md](docs/DATABASE.md) - Diagram ERD, definisi tabel, dan skema Prisma
- [API.md](docs/API.md) - Kontrak endpoint admin dan client TV
- [DESIGN.md](docs/DESIGN.md) - Panduan visual neo-brutalism dan aturan aksesibilitas
- [TASKS.md](docs/TASKS.md) - Daftar backlog implementasi per rilis
