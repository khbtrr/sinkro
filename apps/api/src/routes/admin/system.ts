import { Router } from "express";
import { prisma } from "../../prisma.js";
import { requireRole } from "../../middlewares/auth.js";
import { getDiskUsageInfo } from "../../services/storage.js";

export const adminSystemRouter = Router();

/**
 * GET /api/v1/admin/system/disk
 * Menampilkan status sisa kapasitas ruang penyimpanan media (DEC-018).
 */
adminSystemRouter.get("/disk", requireRole(["ADMIN", "OPERATOR"]), async (_req, res, next) => {
  try {
    const diskInfo = await getDiskUsageInfo();
    res.status(200).json({ data: diskInfo });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/admin/audit
 * Menampilkan riwayat log audit sistem (DEC-018, FR-10).
 */
adminSystemRouter.get("/audit", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const action = req.query.action as string | undefined;
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    const cursor = req.query.cursor as string | undefined;

    const whereClause: any = {};
    if (action) {
      whereClause.action = action;
    }

    const logs = await prisma.auditLog.findMany({
      where: whereClause,
      take: limit + 1,
      skip: cursor ? 1 : 0,
      cursor: cursor ? { id: cursor } : undefined,
      orderBy: { createdAt: "desc" },
    });

    let nextCursor: string | null = null;
    let items = logs;

    if (logs.length > limit) {
      const nextItem = items.pop();
      nextCursor = nextItem ? nextItem.id : null;
    }

    res.status(200).json({
      data: items.map((l) => ({
        id: l.id,
        actor_type: l.actorType,
        actor_id: l.actorId,
        action: l.action,
        target_type: l.targetType,
        target_id: l.targetId,
        detail: l.detail,
        created_at: l.createdAt.toISOString(),
      })),
      meta: {
        next_cursor: nextCursor,
        has_more: nextCursor !== null,
      },
    });
  } catch (err) {
    next(err);
  }
});
