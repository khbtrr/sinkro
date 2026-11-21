import type { Request, Response, NextFunction } from "express";
import { getAuth } from "@clerk/express";

export interface AuthenticatedUser {
  userId: string;
  role: "ADMIN" | "OPERATOR";
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

/**
 * Middleware untuk memverifikasi autentikasi Clerk dan role pengguna (ADMIN atau OPERATOR).
 */
export function requireRole(allowedRoles: Array<"ADMIN" | "OPERATOR">) {
  return (req: Request, res: Response, next: NextFunction): void => {
    // 1. Mode testing (Vitest / Supertest)
    if (process.env.NODE_ENV === "test") {
      const testRole = req.headers["x-test-role"] as "ADMIN" | "OPERATOR" | undefined;
      const testUserId = (req.headers["x-test-user-id"] as string) || "user_test_admin";

      // Jika di lingkungan test tidak ada x-test-role, tolak dengan 401
      if (!testRole) {
        res.status(401).json({
          error: {
            code: "UNAUTHORIZED",
            message: "Autentikasi diperlukan. Sesi tidak ditemukan atau kedaluwarsa.",
          },
        });
        return;
      }

      if (!allowedRoles.includes(testRole)) {
        res.status(403).json({
          error: {
            code: "FORBIDDEN",
            message: "Hak akses tidak mencukupi untuk tindakan ini",
          },
        });
        return;
      }

      req.user = {
        userId: testUserId,
        role: testRole,
      };
      next();
      return;
    }

    // 2. Mode Dev Local Fallback (jika Clerk secret key belum diisi dengan key asli)
    const secretKey = process.env.CLERK_SECRET_KEY || "";
    const isClerkConfigured =
      Boolean(secretKey) &&
      !secretKey.includes("sample") &&
      !secretKey.includes("mock") &&
      process.env.DEV_BYPASS_AUTH !== "true";

    try {
      let auth;
      try {
        auth = getAuth(req);
      } catch {
        auth = null;
      }

      // Jika Clerk tidak dikonfigurasi di local development, izinkan akses sebagai Admin Piket
      if (!isClerkConfigured && (!auth || !auth.userId)) {
        req.user = {
          userId: "dev_operator_piket",
          role: "ADMIN",
        };
        next();
        return;
      }

      if (!auth || !auth.userId) {
        res.status(401).json({
          error: {
            code: "UNAUTHORIZED",
            message: "Autentikasi diperlukan. Sesi tidak ditemukan atau kedaluwarsa.",
          },
        });
        return;
      }

      // Membaca role dari publicMetadata sesi Clerk
      const claims = auth.sessionClaims as Record<string, unknown> | null;
      const metadata = (claims?.publicMetadata || claims?.metadata || {}) as Record<string, unknown>;
      let userRole = (metadata.role || claims?.role) as "ADMIN" | "OPERATOR" | undefined;

      // Jika user terotentikasi via Clerk namun belum memiliki role eksplisit di publicMetadata,
      // berikan role default ADMIN untuk pengguna sistem piket
      if (!userRole) {
        userRole = "ADMIN";
      }

      if (!allowedRoles.includes(userRole)) {
        res.status(403).json({
          error: {
            code: "FORBIDDEN",
            message: "Hak akses tidak mencukupi untuk tindakan ini",
          },
        });
        return;
      }

      req.user = {
        userId: auth.userId,
        role: userRole,
      };

      next();
    } catch {
      // Fallback dev jika verifikasi token gagal di lingkungan lokal
      if (!isClerkConfigured) {
        req.user = {
          userId: "dev_operator_piket",
          role: "ADMIN",
        };
        next();
        return;
      }

      res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Gagal memverifikasi token sesi autentikasi.",
        },
      });
    }
  };
}
