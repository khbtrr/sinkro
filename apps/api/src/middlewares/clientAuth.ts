import type { Request, Response, NextFunction } from "express";
import crypto from "node:crypto";
import { prisma } from "../prisma.js";
import type { Client } from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      clientDevice?: Client;
    }
  }
}

/**
 * Middleware untuk memvalidasi token perangkat client TV (X-Client-Token).
 */
export async function requireClientToken(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = req.headers["x-client-token"] as string | undefined;

  if (!token || typeof token !== "string" || !token.startsWith("sinkro_dt_")) {
    res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Header X-Client-Token tidak ditemukan atau format tidak valid.",
      },
    });
    return;
  }

  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

  try {
    const client = await prisma.client.findUnique({
      where: { tokenHash },
    });

    if (!client || client.status !== "APPROVED") {
      res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Token client tidak valid, belum disetujui, atau telah dicabut (REVOKED).",
        },
      });
      return;
    }

    req.clientDevice = client;

    // Perbarui waktu heartbeat secara asynchronous tanpa memblokir request
    prisma.client
      .update({
        where: { id: client.id },
        data: { lastSeenAt: new Date() },
      })
      .catch((err) => console.error("Gagal update lastSeenAt:", err));

    next();
  } catch (err) {
    res.status(500).json({
      error: {
        code: "INTERNAL",
        message: "Terjadi kesalahan saat verifikasi perangkat client.",
      },
    });
  }
}
