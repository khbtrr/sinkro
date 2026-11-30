import { Router } from "express";
import { prisma } from "../../prisma.js";
import { requireClientToken } from "../../middlewares/clientAuth.js";
import {
  calculateManifestHash,
  selectCurrentSlot,
  SYSTEM_LIMITS,
  type ManifestItem,
} from "@sinkro/shared";
import { loadClientTimeline } from "../../services/manifestBuilder.js";

export const clientManifestRouter = Router();

/**
 * GET /api/v1/client/manifest
 * Adapter kompatibilitas V1 di atas timeline engine V2 (DEC-001, DEC-016, DEC-033).
 */
clientManifestRouter.get("/manifest", requireClientToken, async (req, res, next) => {
  try {
    const client = req.clientDevice!;
    const sinceHash = req.query.since as string | undefined;
    const rawPlayerVersion = req.headers["x-player-version"];
    const reportedVersion =
      typeof rawPlayerVersion === "string" && rawPlayerVersion.trim().length > 0
        ? rawPlayerVersion.trim().slice(0, 50)
        : undefined;
    const now = new Date();

    const { slots, playlists } = await loadClientTimeline(client.id, now, 1);
    const currentSlot = selectCurrentSlot(slots, now);

    let activePlaylistId: string | null = null;
    let activePlaylistName = "Siaran Standby";
    let activePlaylistVersion = 0;
    let items: ManifestItem[] = [];
    let scheduleId = "none";

    if (currentSlot && currentSlot.playlist_id && playlists[currentSlot.playlist_id]) {
      const activePl = playlists[currentSlot.playlist_id];
      activePlaylistId = currentSlot.playlist_id;
      activePlaylistName = activePl.name;
      activePlaylistVersion = activePl.version;
      items = activePl.items;

      if (currentSlot.source === "SCHEDULE" && currentSlot.schedule_id) {
        scheduleId = currentSlot.schedule_id;
      } else if (currentSlot.source === "GROUP_DEFAULT") {
        scheduleId = `group_default:${currentSlot.playlist_id}`;
      } else {
        scheduleId = "default";
      }
    }

    const mediaSha256List = items.map((item) => item.sha256);
    const manifestVersionHash = await calculateManifestHash(
      scheduleId,
      activePlaylistVersion,
      mediaSha256List
    );

    const pollInterval =
      Number(process.env.POLL_INTERVAL_SECONDS) || SYSTEM_LIMITS.POLL_INTERVAL_SECONDS;

    await prisma.client.update({
      where: { id: client.id },
      data: {
        lastSeenAt: now,
        lastSyncAt: now,
        lastManifestHash: manifestVersionHash,
        ...(reportedVersion ? { appVersion: reportedVersion } : {}),
      },
    });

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
 * POST /api/v1/client/heartbeat
 * Memperbarui last_seen_at secara berkala setiap 30 detik (DEC-010).
 */
clientManifestRouter.post("/heartbeat", requireClientToken, async (req, res, next) => {
  try {
    const client = req.clientDevice!;
    await prisma.client.update({
      where: { id: client.id },
      data: { lastSeenAt: new Date() },
    });
    res.status(204).end();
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
