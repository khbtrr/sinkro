import { Router } from "express";
import { prisma } from "../../prisma.js";
import { requireRole } from "../../middlewares/auth.js";

export const adminAuditRouter = Router();

/**
 * Membersihkan log audit yang berumur lebih dari retentionDays (default 180 hari, DEC-018).
 */
export async function cleanupAuditLogs(retentionDays: number = 180): Promise<number> {
  const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const result = await prisma.auditLog.deleteMany({
    where: {
      createdAt: { lt: cutoffDate },
    },
  });
  return result.count;
}

/**
 * GET /api/v1/admin/audit
 * Mengambil riwayat aktivitas sistem untuk auditability (TASK-07).
 */
adminAuditRouter.get("/", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const action = req.query.action as string | undefined;
    const actorId = req.query.actor as string | undefined;
    const limit = Math.min(100, Math.max(1, parseInt((req.query.limit as string) || "50", 10)));
    const offset = Math.max(0, parseInt((req.query.offset as string) || "0", 10));

    const where: any = {};
    if (action) where.action = action;
    if (actorId) where.actorId = { contains: actorId };

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
      }),
    ]);

    res.status(200).json({
      data: {
        logs: logs.map((log) => ({
          id: log.id,
          action: log.action,
          actor_type: log.actorType,
          actor_id: log.actorId,
          target_type: log.targetType,
          target_id: log.targetId,
          details: log.detail,
          created_at: log.createdAt.toISOString(),
        })),
        total,
        limit,
        offset,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/admin/audit/cleanup
 * Menjalankan pembersihan audit log > 180 hari secara manual (Role ADMIN only, DEC-018).
 */
adminAuditRouter.post("/cleanup", requireRole(["ADMIN"]), async (_req, res, next) => {
  try {
    const deletedCount = await cleanupAuditLogs(180);
    res.status(200).json({
      data: {
        cleaned: true,
        deleted_count: deletedCount,
        retention_days: 180,
      },
    });
  } catch (err) {
    next(err);
  }
});
