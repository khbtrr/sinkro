# PRD: Sinkro

## 1. Executive Summary & Product Vision
Sinkro adalah Digital Signage CMS internal berbasis on-premise untuk menggantikan alur manual distribusi konten via flashdisk pada TV meja piket. Konten disimpan terpusat di server; client (TV/player) melakukan auto sync pull berkala untuk mengunduh konten baru (DEC-001). Visi: operator dapat mengubah tayangan TV dari dashboard tanpa menyentuh perangkat fisik, dengan penjadwalan tayang otomatis (DEC-003).

## 2. Problem Statement & Target Users
- Masalah: Update konten butuh cabut flashdisk, salin berkas, putar ulang; rawan human error, tidak ada jadwal otomatis, tidak ada visibilitas status TV.
- Target Users:
  - Operator Piket: mengunggah dan menjadwalkan konten.
  - Admin: pairing client, kelola perangkat, pemantauan audit.
  - Client Device (TV): konsumen konten non-interaktif, auto-registrasi.

## 3. System Scope & User Roles
In-scope: manajemen media (video/gambar/teks/HTML, DEC-002), playlist dan penjadwalan, pairing client via kode unik (DEC-004), auto-sync pull, monitoring status client.

| Aksi | Admin | Operator | Client |
|:---|:---|:---|:---|
| Upload/hapus media | Ya | Ya | Tidak |
| Buat jadwal tayang | Ya | Ya | Tidak |
| Pairing/unpair client | Ya | Tidak | Tidak |
| Lihat status & log sync | Ya | Ya | Tidak |
| Pull manifest & unduh konten | Tidak | Tidak | Ya |

## 4. Functional Requirements

User-Facing (Dashboard Admin: neo brutalism, UX-first, DEC-005, DEC-020)
- FR-01: Operator mengunggah media (mp4, jpg/png, teks, HTML bundle); sistem menyimpan ke local filesystem + metadata.
- FR-02: Operator membuat Playlist berisi urutan media dengan durasi per item dan menandai playlist default (DEC-016).
- FR-03: Operator membuat Schedule: playlist + start_at + end_at (opsional) + prioritas; tayang otomatis tanpa intervensi (DEC-003, DEC-015).
- FR-04: Dashboard menampilkan status tiap client: ONLINE/OFFLINE, versi konten terakhir, waktu sync terakhir (DEC-010).
- FR-05: Admin memasukkan kode pairing 6 digit yang ditampilkan TV untuk approve (DEC-004, DEC-011).

Client-Facing
- FR-06: Client pertama kali boot menampilkan kode unik 6 digit (berlaku 10 menit) dan melakukan registrasi ke server dengan status PENDING (DEC-011).
- FR-07: Setelah disetujui, client polling GET /api/v1/client/manifest tiap 60 detik (DEC-010) dan mengunduh konten yang hash-nya berbeda (DEC-001).
- FR-08: Client memutar playlist sesuai jadwal aktif; fallback ke playlist default bila tidak ada jadwal aktif (DEC-016).

Admin-Facing
- FR-09: Admin dapat unpair/revoke client; client kehilangan token dan kembali ke PENDING (DEC-009).
- FR-10: Audit log mencatat upload, perubahan jadwal, pairing, dan sync gagal selama 180 hari (DEC-018).

V2 Expansion Requirements (Rilis Bertahap 2.0 s/d 2.3)
- FR-11 (2.0): Admin mengelola Grup TV (`priority`, default playlist grup opsional, dan keanggotaan many-to-many client TV, DEC-021, DEC-023).
- FR-12 (2.0): Operator/Admin menargetkan Schedule ke satu atau beberapa Grup TV atau ke seluruh TV (`target_all`), dengan resolusi overlap `priority DESC` > grup spesifik > global > `start_at DESC` > `created_at DESC` (DEC-021, DEC-022).
- FR-13 (2.0): Endpoint `/api/v2/client/manifest` mengirimkan timeline slot lookahead (48 jam), kamus playlist untuk prefetch media, `server_time` untuk sinkronisasi offset jam lokal player, dan `min_player_version`; `/api/v1/client/manifest` dipertahankan sebagai adapter kompatibilitas (DEC-025, DEC-033).
- FR-14 (2.0): Player TV memantau `min_player_version` dan melakukan reload mandiri di batas pergantian item ketika versinya tertinggal; dashboard menampilkan versi player dan indikator `PERLU UPDATE` (DEC-034).
- FR-15 (2.1): Jadwal mendukung pola berulang mingguan (hari Sen s/d Min, jam mulai dan selesai WIB, rentang tanggal berlaku opsional, DEC-024).
- FR-16 (2.1): Dashboard menyediakan visualisasi timeline mingguan per grup dan simulator preview tayangan per TV pada waktu tertentu (DEC-032).
- FR-17 (2.2): Admin mengelola akun dan role pengguna via Clerk API serta membatasi scope grup Operator; playlist memiliki grup pemilik dengan fitur duplikat lintas grup (DEC-027, DEC-028, DEC-029).
- FR-18 (2.3): Admin dan Operator dapat menyiarkan Siaran Darurat (override fullscreen atau running text) ke grup atau seluruh TV melalui polling cepat 5 s/d 10 detik (DEC-026).
- FR-19 (2.3): Player melaporkan item dan slot yang sedang tayang pada heartbeat; sistem mengirim alert ke Telegram Bot dan badge dashboard bila TV offline melebihi ambang waktu (DEC-030, DEC-031).

## 5. Non-Functional Requirements

| Aspek | Target |
|:---|:---|
| Sync latency | Perubahan tayang efektif <= 2x interval polling (<= 120 detik) |
| Throughput unduh | >= 20 Mbps per client (LAN) |
| Availability | 99% jam operasional piket |
| Keamanan | Token client per-device (SHA-256 hash), HTTPS internal, validasi magic bytes berkas |
| Skalabilitas | >= 20 client, >= 500 media |
| UI | Neo brutalism utilitarian, WCAG AA, responsif |

## 6. Technology Stack & Rationale

| Komponen | Teknologi | Alasan |
|:---|:---|:---|
| Frontend Dashboard | Next.js 15 + React 19 | SSR dashboard, App Router, integrasi Clerk (DEC-007) |
| Backend API | Node.js 22 + Express 5 | Ringan, efisien untuk polling manifest dan streaming berkas |
| Player TV | Vite SPA + TypeScript | Standalone kiosk web app, footprint kecil, Cache API & Service Worker (DEC-008) |
| Database | PostgreSQL 16 + Prisma v6 | Relasi jadwal, playlist, media, client, migrasi terkelola |
| Auth | Clerk v6 | Autentikasi admin/operator berbasis cloud; token client terpisah lokal (DEC-006) |
| Storage | Local filesystem | On-premise, tanpa biaya cloud storage (DEC-001) |
| Reverse Proxy | Caddy | Single-origin reverse proxy, auto TLS lokal, zero-CORS (DEC-006, DEC-007) |
| Deployment | Docker Compose | Satu host server piket on-premise |
| Styling | Tailwind v4 + shadcn/ui | Desain neo brutalism konsisten dan cepat (DEC-005, DEC-020) |

## 7. Success Metrics & KPIs

| Metrik | Target |
|:---|:---|
| Waktu update konten | < 2 menit (vs manual) |
| Sync sukses rate | >= 99% |
| Client online | >= 95% waktu operasional |
| Error pairing | < 1% percobaan |

## 8. Risk Analysis & Mitigation

| Risiko | Dampak | Mitigasi |
|:---|:---|:---|
| Client offline saat jadwal ganti | Konten basi | Cache konten terakhir di Cache API + retry backoff |
| Storage penuh | Sync gagal | Kuota disk, pemantauan kapasitas, dan alert < 10% di dashboard |
| HTML berbahaya | XSS di TV | Ekstrak zip aman (anti zip-slip) + render di sandbox iframe |
| Pairing code ditebak | Client palsu | Kode berlaku 10 menit, rate limit 5 req/menit, lockout 15 menit setelah 10 kali gagal |

## 9. Constraints & Assumptions
- Single-tenant, jaringan LAN internal, server on-premise.
- Server memiliki akses internet keluar untuk keperluan autentikasi Clerk (DEC-006).
- Interval polling 60 detik (dapat diubah via env), kode pairing berlaku 10 menit (DEC-010, DEC-011).
- Perangkat TV menjalankan browser Chromium modern dalam mode kiosk (DEC-008).

## 10. Out of Scope
- Multi-tenant / SaaS publik.
- Push sync realtime berbasis WebSocket/SSE (tetap menggunakan arsitektur pull polling, termasuk polling ringan untuk Siaran Darurat sesuai DEC-001 dan DEC-026).
- Cloud object storage / CDN eksternal.
- Mobile application native.
- Analytics penonton atau eye-tracking kamera.

## 11. Roadmap V2

Pengembangan V2 berfokus pada skala multi-lokasi/grup di dalam satu jaringan LAN gedung dengan tahapan rilis:
1. **Rilis 2.0 (Fondasi Grup & Manifest v2)**: Grup TV many-to-many, default playlist per grup, penargetan jadwal per grup/global, manifest v2 berbasis timeline lookahead + sinkronisasi jam server, adapter manifest v1, perbaikan endpoint heartbeat, dan auto-update player.
2. **Rilis 2.1 (Penjadwalan Berulang & Evaluasi Visual)**: Jadwal berulang pola mingguan, tampilan timeline mingguan read-only per grup, serta simulasi preview tayangan per TV.
3. **Rilis 2.2 (Tata Kelola Akses & Kepemilikan)**: Manajemen pengguna/role di dashboard via Clerk API, pembatasan scope grup Operator, dan kepemilikan playlist berbasis grup beserta aksi duplikat.
4. **Rilis 2.3 (Operasional Darurat & Monitoring Aktif)**: Siaran Darurat override, pelaporan item sedang tayang via heartbeat, dan notifikasi Telegram Bot untuk TV offline.
