import { Router } from "express";
import { prisma } from "../../prisma.js";
import { requireClientToken } from "../../middlewares/clientAuth.js";
import {
  calculateManifestHash,
  resolveActiveSchedule,
  SYSTEM_LIMITS,
} from "@sinkro/shared";

export const clientManifestRouter = Router();

/**
 * GET /api/v1/client/manifest
 * Endpoint inti sinkronisasi TV client (DEC-001, DEC-010, DEC-016).
 */
clientManifestRouter.get("/manifest", requireClientToken, async (req, res, next) => {
  try {
    const client = req.clientDevice!;
    const sinceHash = req.query.since as string | undefined;
    const now = new Date();

    // 1. Cari jadwal yang memenuhi kriteria waktu
    const allSchedules = await prisma.schedule.findMany({
      where: {
        isActive: true,
        startAt: { lte: now },
      },
      include: {
        playlist: {
          include: {
            items: {
              orderBy: { position: "asc" },
              include: { media: true },
            },
          },
        },
      },
    });

    const activeSchedule = resolveActiveSchedule(allSchedules, now);

    let activePlaylistId: string | null = null;
    let activePlaylistName: string = "Siaran Standby";
    let activePlaylistVersion = 0;
    let playlistItems: any[] = [];
    let scheduleId = "none";

    if (activeSchedule) {
      scheduleId = activeSchedule.id;
      activePlaylistId = activeSchedule.playlist.id;
      activePlaylistName = activeSchedule.playlist.name;
      activePlaylistVersion = activeSchedule.playlist.version;
      playlistItems = activeSchedule.playlist.items;
    } else {
      // Fallback ke playlist default jika tidak ada jadwal aktif (DEC-016)
      const defaultPlaylist = await prisma.playlist.findFirst({
        where: { isDefault: true },
        include: {
          items: {
            orderBy: { position: "asc" },
            include: { media: true },
          },
        },
      });

      if (defaultPlaylist) {
        scheduleId = "default";
        activePlaylistId = defaultPlaylist.id;
        activePlaylistName = defaultPlaylist.name;
        activePlaylistVersion = defaultPlaylist.version;
        playlistItems = defaultPlaylist.items;
      }
    }

    // Ekstrak sha256 media secara berurutan sesuai position
    const mediaSha256List = playlistItems.map((item) => item.media.sha256);

    // Hitung hash versi manifest deterministik (DEC-016)
    const manifestVersionHash = await calculateManifestHash(
      scheduleId,
      activePlaylistVersion,
      mediaSha256List
    );

    const pollInterval =
      Number(process.env.POLL_INTERVAL_SECONDS) || SYSTEM_LIMITS.POLL_INTERVAL_SECONDS;

    // Perbarui status sync client di database
    await prisma.client.update({
      where: { id: client.id },
      data: {
        lastSeenAt: now,
        lastSyncAt: now,
        lastManifestHash: manifestVersionHash,
      },
    });

    // Jika hash sama persis -> beri respons ringan unchanged: true (DEC-016)
    if (sinceHash && sinceHash === manifestVersionHash) {
      res.status(200).json({
        data: {
          unchanged: true,
          manifest_version: manifestVersionHash,
          poll_interval_seconds: pollInterval,
        },
      });
      return;
    }

    // Manifest berubah atau baru pertama kali -> kirim daftar item lengkap
    const items = playlistItems.map((item) => ({
      media_id: item.media.id,
      title: item.media.title,
      type: item.media.type,
      sha256: item.media.sha256,
      size_bytes: item.media.sizeBytes,
      download_url: `/api/v1/client/media/${item.media.id}/content`,
      duration_seconds: item.durationSec,
      position: item.position,
      text_content: item.media.textContent,
    }));

    res.status(200).json({
      data: {
        unchanged: false,
        manifest_version: manifestVersionHash,
        poll_interval_seconds: pollInterval,
        schedule_id: scheduleId === "none" ? undefined : scheduleId,
        playlist_id: activePlaylistId || undefined,
        playlist_name: activePlaylistName,
        items,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/client/sync-failure
 * TV client melaporkan kegagalan saat proses unduh atau verifikasi hash (DEC-018, FR-10).
 */
clientManifestRouter.post("/sync-failure", requireClientToken, async (req, res, next) => {
  try {
    const client = req.clientDevice!;
    const { error_message, media_id, sha256 } = req.body;

    await prisma.auditLog.create({
      data: {
        actorType: "CLIENT",
        actorId: client.id,
        action: "SYNC_FAILED",
        targetType: "MEDIA",
        targetId: media_id || null,
        detail: {
          deviceName: client.deviceName,
          error_message: String(error_message || "Unknown error"),
          sha256: sha256 || null,
        },
      },
    });

    res.status(200).json({ data: { recorded: true } });
  } catch (err) {
    next(err);
  }
});
