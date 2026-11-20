# PRD: Sinkro

## 1. Executive Summary & Product Vision
Sinkro adalah Digital Signage CMS internal berbasis on-premise untuk menggantikan alur manual distribusi konten via flashdisk pada TV meja piket. Konten disimpan terpusat di server; client (TV/player) melakukan **auto sync pull** berkala untuk mengunduh konten baru (DEC-001). Visi: operator dapat mengubah tayangan TV dari dashboard tanpa menyentuh perangkat fisik, dengan penjadwalan tayang otomatis (DEC-003).

## 2. Problem Statement & Target Users
- **Masalah:** Update konten butuh cabut flashdisk → copy → putar ulang; rawan human error, tidak ada jadwal, tidak ada visibilitas status TV.
- **Target Users:**
  - **Operator Piket** — mengunggah & menjadwalkan konten.
  - **Admin** — pairing client, kelola user, audit.
  - **Client Device (TV)** — konsumen konten non-interaktif, auto-registrasi.

## 3. System Scope & User Roles
In-scope: manajemen media (video/gambar/teks/HTML — DEC-002), playlist & penjadwalan, pairing client via kode unik (DEC-004), auto-sync pull, monitoring status client.

| Aksi | Admin | Operator | Client |
|:---|:---|:---|:---|
| Upload/hapus media | ✅ | ✅ | ❌ |
| Buat jadwal tayang | ✅ | ✅ | ❌ |
| Pairing/unpair client | ✅ | ❌ | ❌ |
| Lihat status & log sync | ✅ | ✅ | ❌ |
| Pull manifest & unduh konten | ❌ | ❌ | ✅ |

## 4. Functional Requirements

**User-Facing (Dashboard Admin — neo brutalism, UX-first, DEC-005)**
- **FR-01** Operator mengunggah media (mp4, jpg/png, teks, HTML bundle); sistem menyimpan ke local filesystem + metadata.
- **FR-02** Operator membuat **Playlist** berisi urutan media dengan durasi per item.
- **FR-03** Operator membuat **Schedule**: playlist + `start_at` + `end_at` + prioritas; tayang otomatis tanpa intervensi (DEC-003).
- **FR-04** Dashboard menampilkan status tiap client: `ONLINE/OFFLINE`, versi konten terakhir, waktu sync terakhir.
- **FR-05** Admin melihat kode pairing 6 digit yang ditampilkan TV dan memasukkannya untuk approve (DEC-004).

**Client-Facing**
- **FR-06** Client pertama kali boot menampilkan kode unik & melakukan registrasi ke server (status `PENDING`).
- **FR-07** Setelah di-approve, client polling `GET /api/v1/client/manifest` tiap interval (default `TBD`, usul 60s) dan mengunduh konten yang hash-nya berbeda (DEC-001).
- **FR-08** Client memutar playlist sesuai jadwal aktif; fallback ke konten default bila kosong.

**Admin-Facing**
- **FR-09** Admin dapat unpair/revoke client; client kehilangan token & kembali ke `PENDING`.
- **FR-10** Audit log mencatat upload, perubahan jadwal, pairing, dan sync gagal.

## 5. Non-Functional Requirements

| Aspek | Target |
|:---|:---|
| Sync latency | Perubahan tayang efektif ≤ 2× interval polling |
| Throughput unduh | ≥ 20 Mbps per client (LAN) |
| Availability | 99% jam operasional piket |
| Keamanan | Token client per-device, HTTPS internal, validasi tipe file |
| Skalabilitas | ≥ 20 client, ≥ 500 media |
| UI | Neo brutalism, aksesibel, responsif |

## 6. Technology Stack & Rationale

| Component | Technology | Why |
|:---|:---|:---|
| Frontend | Next.js 15 + React 19 | SSR dashboard, App Router untuk rute admin/client |
| Backend | Node.js 22 + Express 5 | Ringan, cocok polling & file streaming |
| Database | PostgreSQL 16 + Prisma v6 | Relasi jadwal–playlist–media, migrasi aman |
| Auth | Clerk v6 | Auth admin/operator cepat; token client terpisah |
| Storage | Local filesystem | On-premise, tanpa biaya cloud (DEC-001) |
| Deployment | Docker Compose | Satu host server piket |
| Styling | Tailwind v4 + shadcn/ui | Neo brutalism cepat, komponen konsisten |

## 7. Success Metrics & KPIs

| Metrik | Target |
|:---|:---|
| Waktu update konten | < 2 menit (vs manual) |
| Sync sukses rate | ≥ 99% |
| Client online | ≥ 95% waktu operasional |
| Error pairing | < 1% percobaan |

## 8. Risk Analysis & Mitigation

| Risk | Impact | Mitigation |
|:---|:---|:---|
| Client offline saat jadwal ganti | Konten basi | Cache konten terakhir + retry backoff |
| Storage penuh | Sync gagal | Kuota & alert disk usage |
| HTML berbahaya | XSS di TV | Sanitasi + render di sandbox iframe |
| Pairing code ditebak | Client palsu | Kode expire `TBD`, rate-limit |

## 9. Constraints & Assumptions
- Single-tenant, jaringan LAN internal, server on-premise.
- Interval polling & masa berlaku kode pairing: **TBD**.
- Asumsi TV mendukung browser/kiosk modern.

## 10. Out of Scope
- Multi-tenant / SaaS publik.
- Push sync realtime (WebSocket) — memakai pull (DEC-001).
- CDN / cloud storage.
- Mobile app native.
- Analytics penonton / eye-tracking.