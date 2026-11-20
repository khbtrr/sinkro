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
    // Mode testing mock auth
    if (process.env.NODE_ENV === "test") {
      const testRole = req.headers["x-test-role"] as "ADMIN" | "OPERATOR" | undefined;
      const testUserId = (req.headers["x-test-user-id"] as string) || "user_test_admin";

      if (testRole) {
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
    }

    try {
      let auth;
      try {
        auth = getAuth(req);
      } catch {
        auth = null;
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
      const userRole = (metadata.role || claims?.role) as "ADMIN" | "OPERATOR" | undefined;

      if (!userRole || !allowedRoles.includes(userRole)) {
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
    } catch (err) {
      res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Gagal memverifikasi token sesi autentikasi.",
        },
      });
    }
  };
}
