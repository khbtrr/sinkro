import { Router } from "express";
import crypto from "node:crypto";
import { prisma } from "../../prisma.js";
import { ClientRegisterInputSchema, SYSTEM_LIMITS } from "@sinkro/shared";
import { ApiError } from "../../middlewares/errorHandler.js";

export const clientRegisterRouter = Router();

// In-memory rate limiting sederhana per IP untuk register (5 req / menit)
const registerRateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRegisterRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = registerRateLimitMap.get(ip);

  if (!entry || now > entry.resetAt) {
    registerRateLimitMap.set(ip, { count: 1, resetAt: now + 60 * 1000 });
    return true;
  }

  if (entry.count >= 5) {
    return false;
  }

  entry.count += 1;
  return true;
}

async function generateUniquePairingCode(): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const existing = await prisma.client.findFirst({
      where: {
        pairingCode: code,
        status: "PENDING",
        pairingExpiresAt: {
          gt: new Date(),
        },
      },
    });
    if (!existing) {
      return code;
    }
  }
  // Fallback random hex digit substring
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * POST /api/v1/client/register
 * Registrasi client TV baru (atau pembaruan kode pairing client).
 */
clientRegisterRouter.post("/register", async (req, res, next) => {
  try {
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    if (!checkRegisterRateLimit(clientIp)) {
      throw new ApiError(429, "RATE_LIMITED", "Terlalu banyak permintaan registrasi. Tunggu 1 menit.");
    }

    const input = ClientRegisterInputSchema.parse(req.body);
    const pairingCode = await generateUniquePairingCode();
    const expiresAt = new Date(Date.now() + SYSTEM_LIMITS.PAIRING_EXPIRY_MINUTES * 60 * 1000);

    const existingClient = await prisma.client.findUnique({
      where: { deviceFingerprint: input.device_fingerprint },
    });

    let clientRecord;

    if (existingClient) {
      // Perbarui record lama (DEC-009)
      clientRecord = await prisma.client.update({
        where: { id: existingClient.id },
        data: {
          deviceName: input.device_name || existingClient.deviceName || "TV Kiosk",
          appVersion: input.app_version || existingClient.appVersion,
          pairingCode,
          pairingExpiresAt: expiresAt,
          status: "PENDING",
          tokenHash: null,
          lastSeenAt: new Date(),
        },
      });
    } else {
      clientRecord = await prisma.client.create({
        data: {
          deviceFingerprint: input.device_fingerprint,
          deviceName: input.device_name || "TV Kiosk",
          appVersion: input.app_version || "1.0.0",
          pairingCode,
          pairingExpiresAt: expiresAt,
          status: "PENDING",
          lastSeenAt: new Date(),
        },
      });
    }

    res.status(201).json({
      data: {
        client_id: clientRecord.id,
        pairing_code: clientRecord.pairingCode,
        pairing_expires_at: clientRecord.pairingExpiresAt?.toISOString(),
        status: clientRecord.status,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/client/pairing-status
 * Polling status pairing dari perangkat TV yang menampilkan kode.
 */
clientRegisterRouter.get("/pairing-status", async (req, res, next) => {
  try {
    const clientId = req.headers["x-client-id"] as string | undefined;
    const pairingCode = req.headers["x-pairing-code"] as string | undefined;

    if (!clientId) {
      throw new ApiError(400, "VALIDATION_ERROR", "Header X-Client-Id diperlukan");
    }

    const client = await prisma.client.findUnique({
      where: { id: clientId },
    });

    if (!client) {
      throw new ApiError(404, "NOT_FOUND", "Perangkat tidak ditemukan");
    }

    // Perbarui heartbeat
    await prisma.client.update({
      where: { id: client.id },
      data: { lastSeenAt: new Date() },
    });

    if (client.status === "APPROVED") {
      // Periksa apakah token sementara tersimpan di memory / diterbitkan
      // Untuk menyerahkan token satu kali kepada client:
      const transientToken = temporaryApprovedTokenMap.get(client.id);
      if (transientToken) {
        temporaryApprovedTokenMap.delete(client.id);
        res.status(200).json({
          data: {
            status: "APPROVED",
            device_token: transientToken,
          },
        });
        return;
      }

      res.status(200).json({
        data: {
          status: "APPROVED",
        },
      });
      return;
    }

    if (client.status === "REVOKED") {
      res.status(200).json({
        data: {
          status: "REVOKED",
        },
      });
      return;
    }

    // Masih PENDING: cek apakah kode pairing sudah kedaluwarsa
    if (client.pairingExpiresAt && new Date() > client.pairingExpiresAt) {
      throw new ApiError(410, "GONE", "Kode pairing telah kedaluwarsa. Silakan registrasi ulang.");
    }

    res.status(200).json({
      data: {
        status: "PENDING",
        pairing_expires_at: client.pairingExpiresAt?.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Map sementara untuk menyerahkan plaintext token ke TV satu kali saat approve
export const temporaryApprovedTokenMap = new Map<string, string>();
