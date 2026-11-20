import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/prisma.js";

describe("TASK-07: Audit Log API & Retention Cleanup (DEC-018)", () => {
  let oldLogId: string;
  let recentLogId: string;

  beforeAll(async () => {
    // 1. Buat log lama (> 200 hari yang lalu)
    const oldDate = new Date(Date.now() - 200 * 24 * 60 * 60 * 1000);
    const oldLog = await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: "user_old_test",
        action: "MEDIA_UPLOAD",
        targetType: "MEDIA",
        targetId: "m1",
        detail: { note: "berkas lama" },
        createdAt: oldDate,
      },
    });
    oldLogId = oldLog.id;

    // 2. Buat log baru (hari ini)
    const recentLog = await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: "admin_test",
        action: "CLIENT_PAIRED",
        targetType: "CLIENT",
        targetId: "c1",
        detail: { client_name: "TV Lobby Uji" },
      },
    });
    recentLogId = recentLog.id;
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({
      where: { id: { in: [oldLogId, recentLogId] } },
    }).catch(() => {});
    await prisma.$disconnect();
  });

  it("GET /api/v1/admin/audit tanpa autentikasi -> 401 UNAUTHORIZED", async () => {
    const res = await request(app).get("/api/v1/admin/audit");
    expect(res.status).toBe(401);
  });

  it("GET /api/v1/admin/audit dengan role OPERATOR -> 200 OK daftar audit log", async () => {
    const res = await request(app)
      .get("/api/v1/admin/audit")
      .set("x-test-role", "OPERATOR");

    expect(res.status).toBe(200);
    expect(res.body.data.logs).toBeDefined();
    expect(Array.isArray(res.body.data.logs)).toBe(true);
    expect(res.body.data.total).toBeGreaterThanOrEqual(2);
  });

  it("GET /api/v1/admin/audit dengan filter ?action=CLIENT_PAIRED -> 200 OK hanya aksi yang cocok", async () => {
    const res = await request(app)
      .get("/api/v1/admin/audit?action=CLIENT_PAIRED")
      .set("x-test-role", "OPERATOR");

    expect(res.status).toBe(200);
    expect(res.body.data.logs.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data.logs.every((l: any) => l.action === "CLIENT_PAIRED")).toBe(true);
  });

  it("POST /api/v1/admin/audit/cleanup dengan role OPERATOR -> 403 FORBIDDEN (ADMIN only)", async () => {
    const res = await request(app)
      .post("/api/v1/admin/audit/cleanup")
      .set("x-test-role", "OPERATOR");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("POST /api/v1/admin/audit/cleanup dengan role ADMIN -> 200 OK hapus log > 180 hari", async () => {
    const res = await request(app)
      .post("/api/v1/admin/audit/cleanup")
      .set("x-test-role", "ADMIN");

    expect(res.status).toBe(200);
    expect(res.body.data.cleaned).toBe(true);
    expect(res.body.data.deleted_count).toBeGreaterThanOrEqual(1);

    // Verifikasi log lama terhapus dari database
    const oldLogCheck = await prisma.auditLog.findUnique({ where: { id: oldLogId } });
    expect(oldLogCheck).toBeNull();

    // Verifikasi log baru tetap utuh
    const recentLogCheck = await prisma.auditLog.findUnique({ where: { id: recentLogId } });
    expect(recentLogCheck).not.toBeNull();
  });
});
