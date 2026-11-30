import { Router } from "express";
import { prisma } from "../../prisma.js";
import { requireClientToken } from "../../middlewares/clientAuth.js";
import { calculateManifestV2Hash, SYSTEM_LIMITS } from "@sinkro/shared";
import { loadClientTimeline } from "../../services/manifestBuilder.js";

export const clientManifestV2Router = Router();

/**
 * GET /api/v2/client/manifest
 * Endpoint sinkronisasi timeline lookahead v2 beserta sinkronisasi jam server
 * dan versi minimal player untuk auto-update (DEC-025, DEC-033, DEC-034).
 */
clientManifestV2Router.get("/manifest", requireClientToken, async (req, res, next) => {
  try {
    const client = req.clientDevice!;
    const sinceHash = req.query.since as string | undefined;
    const rawPlayerVersion = req.headers["x-player-version"];
    const reportedVersion =
      typeof rawPlayerVersion === "string" && rawPlayerVersion.trim().length > 0
        ? rawPlayerVersion.trim().slice(0, 50)
        : undefined;

    const now = new Date();
    const { to, slots, playlists } = await loadClientTimeline(client.id, now);
    const manifestVersionHash = await calculateManifestV2Hash(slots, playlists);

    const pollInterval =
      Number(process.env.POLL_INTERVAL_SECONDS) || SYSTEM_LIMITS.POLL_INTERVAL_SECONDS;
    const minPlayerVersion = process.env.MIN_PLAYER_VERSION?.trim() || null;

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
          server_time: now.toISOString(),
          min_player_version: minPlayerVersion,
        },
      });
      return;
    }

    res.status(200).json({
      data: {
        unchanged: false,
        manifest_version: manifestVersionHash,
        poll_interval_seconds: pollInterval,
        server_time: now.toISOString(),
        min_player_version: minPlayerVersion,
        window: {
          from: now.toISOString(),
          to: to.toISOString(),
        },
        slots,
        playlists,
      },
    });
  } catch (err) {
    next(err);
  }
});
