import { Router } from "express";
import crypto from "node:crypto";
import { prisma } from "../../prisma.js";
import { AdminPairInputSchema, isPlayerOutdated, SYSTEM_LIMITS } from "@sinkro/shared";
import { ApiError } from "../../middlewares/errorHandler.js";
import { requireRole } from "../../middlewares/auth.js";
import { temporaryApprovedTokenMap } from "../client/register.js";

export const adminClientsRouter = Router();

// Rate limiting & lockout state untuk admin pairing (DEC-011)
interface AdminPairRateLimit {
  failedAttemptsMinute: number;
  minuteResetAt: number;
  totalConsecutiveFails: number;
  lockedUntil?: number;
}
const adminPairLimits = new Map<string, AdminPairRateLimit>();

function checkAdminPairLockout(adminId: string): void {
  const now = Date.now();
  const limit = adminPairLimits.get(adminId);

  if (!limit) return;

  if (limit.lockedUntil && now < limit.lockedUntil) {
    const remainingMinutes = Math.ceil((limit.lockedUntil - now) / 60000);
    throw new ApiError(
      429,
      "RATE_LIMITED",
      `Akun terkunci sementara untuk aksi pairing karena terlalu banyak kegagalan. Coba lagi dalam ${remainingMinutes} menit.`
    );
  }

  if (now > limit.minuteResetAt) {
    limit.failedAttemptsMinute = 0;
    limit.minuteResetAt = now + 60 * 1000;
  }

  if (limit.failedAttemptsMinute >= SYSTEM_LIMITS.MAX_FAILED_PAIRING_ATTEMPTS) {
    throw new ApiError(
      429,
      "RATE_LIMITED",
      "Terlalu banyak percobaan kode pairing salah dalam 1 menit. Tunggu sesaat."
    );
  }
}

function recordAdminPairFailure(adminId: string): void {
  const now = Date.now();
  let limit = adminPairLimits.get(adminId);

  if (!limit) {
    limit = {
      failedAttemptsMinute: 1,
      minuteResetAt: now + 60 * 1000,
      totalConsecutiveFails: 1,
    };
    adminPairLimits.set(adminId, limit);
    return;
  }

  limit.failedAttemptsMinute += 1;
  limit.totalConsecutiveFails += 1;

  if (limit.totalConsecutiveFails >= 10) {
    limit.lockedUntil = now + SYSTEM_LIMITS.PAIRING_LOCKOUT_MINUTES * 60 * 1000;
  }
}

function recordAdminPairSuccess(adminId: string): void {
  adminPairLimits.delete(adminId);
}

/**
 * POST /api/v1/admin/clients/pair
 * Menyetujui pairing TV baru berdasarkan kode 6 digit.
 */
adminClientsRouter.post("/pair", requireRole(["ADMIN"]), async (req, res, next) => {
  try {
    const adminId = req.user!.userId;
    checkAdminPairLockout(adminId);

    const input = AdminPairInputSchema.parse(req.body);

    const client = await prisma.client.findFirst({
      where: {
        pairingCode: input.pairing_code,
        status: "PENDING",
      },
    });

    if (!client) {
      recordAdminPairFailure(adminId);
      throw new ApiError(404, "NOT_FOUND", "Kode pairing tidak ditemukan atau sudah tidak aktif");
    }

    if (client.pairingExpiresAt && new Date() > client.pairingExpiresAt) {
      recordAdminPairFailure(adminId);
      throw new ApiError(410, "GONE", "Kode pairing telah kedaluwarsa");
    }

    // Generate secure device token
    const rawToken = "sinkro_dt_" + crypto.randomBytes(24).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

    const updatedClient = await prisma.client.update({
      where: { id: client.id },
      data: {
        deviceName: input.device_name || client.deviceName,
        status: "APPROVED",
        tokenHash,
        pairingCode: null, // Kode dibersihkan setelah approve
        pairingExpiresAt: null,
        approvedAt: new Date(),
        approvedBy: adminId,
        lastSeenAt: new Date(),
      },
    });

    // Simpan token sementara di memory agar TV dapat menariknya lewat polling
    temporaryApprovedTokenMap.set(updatedClient.id, rawToken);
    recordAdminPairSuccess(adminId);

    // Audit log
    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: adminId,
        action: "CLIENT_PAIRED",
        targetType: "CLIENT",
        targetId: updatedClient.id,
        detail: {
          deviceName: updatedClient.deviceName,
          fingerprint: updatedClient.deviceFingerprint,
        },
      },
    });

    res.status(200).json({
      data: {
        client_id: updatedClient.id,
        device_name: updatedClient.deviceName,
        status: updatedClient.status,
        approved_at: updatedClient.approvedAt?.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/admin/clients/:id/revoke
 * Mencabut izin client TV (unpair).
 */
adminClientsRouter.post("/:id/revoke", requireRole(["ADMIN"]), async (req, res, next) => {
  try {
    const clientId = String(req.params.id);
    const adminId = req.user!.userId;

    const client = await prisma.client.findUnique({
      where: { id: clientId },
    });

    if (!client) {
      throw new ApiError(404, "NOT_FOUND", "Client tidak ditemukan");
    }

    const updated = await prisma.client.update({
      where: { id: clientId },
      data: {
        status: "REVOKED",
        tokenHash: null,
      },
    });

    temporaryApprovedTokenMap.delete(clientId);

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: adminId,
        action: "CLIENT_REVOKED",
        targetType: "CLIENT",
        targetId: clientId,
        detail: { deviceName: client.deviceName },
      },
    });

    res.status(200).json({
      data: {
        client_id: updated.id,
        status: updated.status,
        revoked_at: new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/v1/admin/clients/:id
 * Menghapus data perangkat TV dari sistem (DEC-004, DEC-009).
 */
adminClientsRouter.delete("/:id", requireRole(["ADMIN"]), async (req, res, next) => {
  try {
    const clientId = String(req.params.id);
    const adminId = req.user!.userId;

    const client = await prisma.client.findUnique({
      where: { id: clientId },
    });

    if (!client) {
      throw new ApiError(404, "NOT_FOUND", "Perangkat TV tidak ditemukan");
    }

    // Bersihkan token sementara jika masih ada
    temporaryApprovedTokenMap.delete(clientId);

    await prisma.client.delete({
      where: { id: clientId },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: adminId,
        action: "CLIENT_DELETED",
        targetType: "CLIENT",
        targetId: clientId,
        detail: {
          deviceName: client.deviceName,
          fingerprint: client.deviceFingerprint,
          previousStatus: client.status,
        },
      },
    });

    res.status(200).json({
      data: {
        client_id: clientId,
        deleted: true,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/admin/clients
 * Menampilkan daftar seluruh TV client beserta status koneksi, grup, dan status update versi player.
 */
adminClientsRouter.get("/", requireRole(["ADMIN", "OPERATOR"]), async (_req, res, next) => {
  try {
    const clients = await prisma.client.findMany({
      include: {
        groups: {
          include: {
            group: {
              select: { id: true, name: true },
            },
          },
        },
      },
      orderBy: [{ lastSeenAt: "desc" }, { id: "desc" }],
    });

    const now = Date.now();
    const thresholdMs = SYSTEM_LIMITS.OFFLINE_THRESHOLD_SECONDS * 1000;
    const minPlayerVersion = process.env.MIN_PLAYER_VERSION?.trim() || null;

    const data = clients.map((c) => {
      let connectionStatus: "ONLINE" | "OFFLINE" = "OFFLINE";
      if (c.status === "APPROVED" && c.lastSeenAt) {
        if (now - c.lastSeenAt.getTime() <= thresholdMs) {
          connectionStatus = "ONLINE";
        }
      }

      const effectiveVersion = c.appVersion ?? (c.status === "APPROVED" ? "1.0.0" : null);
      const needsUpdate =
        c.status === "APPROVED" ? isPlayerOutdated(effectiveVersion, minPlayerVersion) : false;

      return {
        id: c.id,
        device_name: c.deviceName,
        app_version: c.appVersion,
        needs_update: needsUpdate,
        groups: c.groups.map((m) => ({ id: m.group.id, name: m.group.name })),
        status: c.status,
        connection_status: connectionStatus,
        last_seen_at: c.lastSeenAt?.toISOString() || null,
        last_sync_at: c.lastSyncAt?.toISOString() || null,
        last_manifest_hash: c.lastManifestHash,
        approved_at: c.approvedAt?.toISOString() || null,
      };
    });

    res.status(200).json({ data });
  } catch (err) {
    next(err);
  }
});
