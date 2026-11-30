import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/prisma.js";

describe("TASK-08: Manajemen Grup TV & Anggota (CRUD, Proteksi Jadwal, Audit)", () => {
  let playlistId: string;
  let clientAId: string;
  let clientBId: string;
  let groupAId: string;
  let groupBId: string;
  let soleScheduleId: string;

  beforeAll(async () => {
    const pl = await prisma.playlist.create({
      data: { name: `Playlist Default Grup Test ${Date.now()}`, version: 1 },
    });
    playlistId = pl.id;

    const cA = await prisma.client.create({
      data: {
        deviceFingerprint: `grp_test_fp_a_${Date.now()}`,
        deviceName: "TV Grup A",
        status: "APPROVED",
      },
    });
    clientAId = cA.id;

    const cB = await prisma.client.create({
      data: {
        deviceFingerprint: `grp_test_fp_b_${Date.now()}`,
        deviceName: "TV Grup B",
        status: "APPROVED",
      },
    });
    clientBId = cB.id;
  });

  afterAll(async () => {
    if (soleScheduleId) {
      await prisma.schedule.delete({ where: { id: soleScheduleId } }).catch(() => {});
    }
    if (groupAId) {
      await prisma.clientGroup.delete({ where: { id: groupAId } }).catch(() => {});
    }
    if (groupBId) {
      await prisma.clientGroup.delete({ where: { id: groupBId } }).catch(() => {});
    }
    if (clientAId) {
      await prisma.client.delete({ where: { id: clientAId } }).catch(() => {});
    }
    if (clientBId) {
      await prisma.client.delete({ where: { id: clientBId } }).catch(() => {});
    }
    if (playlistId) {
      await prisma.playlist.delete({ where: { id: playlistId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  it("POST /api/v1/admin/groups oleh OPERATOR -> 403 FORBIDDEN", async () => {
    const res = await request(app)
      .post("/api/v1/admin/groups")
      .set("x-test-role", "OPERATOR")
      .send({ name: "Grup Ilegal", priority: 5 });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("POST /api/v1/admin/groups oleh ADMIN -> 201 Created dan tercatat di audit log", async () => {
    const uniqueName = `Lobi Utama ${Date.now()}`;
    const res = await request(app)
      .post("/api/v1/admin/groups")
      .set("x-test-role", "ADMIN")
      .send({
        name: uniqueName,
        priority: 20,
        default_playlist_id: playlistId,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.name).toBe(uniqueName);
    expect(res.body.data.priority).toBe(20);
    expect(res.body.data.default_playlist_id).toBe(playlistId);
    groupAId = res.body.data.id;

    const log = await prisma.auditLog.findFirst({
      where: { action: "GROUP_CREATE", targetId: groupAId },
    });
    expect(log).not.toBeNull();
  });

  it("POST /api/v1/admin/groups dengan nama duplikat -> 409 CONFLICT", async () => {
    const existing = await prisma.clientGroup.findUnique({ where: { id: groupAId } });
    const res = await request(app)
      .post("/api/v1/admin/groups")
      .set("x-test-role", "ADMIN")
      .send({ name: existing!.name, priority: 1 });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("GET /api/v1/admin/groups oleh OPERATOR -> 200 OK read-only", async () => {
    const res = await request(app)
      .get("/api/v1/admin/groups")
      .set("x-test-role", "OPERATOR");

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.some((g: { id: string }) => g.id === groupAId)).toBe(true);
  });

  it("PUT /api/v1/admin/groups/:id/members mengganti anggota secara transaksional", async () => {
    const res1 = await request(app)
      .put(`/api/v1/admin/groups/${groupAId}/members`)
      .set("x-test-role", "ADMIN")
      .send({ client_ids: [clientAId, clientBId] });

    expect(res1.status).toBe(200);
    expect(res1.body.data.member_count).toBe(2);

    const res2 = await request(app)
      .put(`/api/v1/admin/groups/${groupAId}/members`)
      .set("x-test-role", "ADMIN")
      .send({ client_ids: [clientAId] });

    expect(res2.status).toBe(200);
    expect(res2.body.data.member_count).toBe(1);
    expect(res2.body.data.member_ids).toEqual([clientAId]);
  });

  it("PATCH /api/v1/admin/groups/:id mengubah prioritas grup", async () => {
    const res = await request(app)
      .patch(`/api/v1/admin/groups/${groupAId}`)
      .set("x-test-role", "ADMIN")
      .send({ priority: 35 });

    expect(res.status).toBe(200);
    expect(res.body.data.priority).toBe(35);
  });

  it("DELETE /api/v1/admin/groups/:id ditolak 409 jika menjadi satu-satunya target sebuah jadwal", async () => {
    const sched = await prisma.schedule.create({
      data: {
        name: "Jadwal Khusus Lobi",
        playlistId,
        startAt: new Date(),
        endAt: new Date(Date.now() + 3600000),
        priority: 10,
        isActive: true,
        targetAll: false,
        targets: {
          create: [{ groupId: groupAId }],
        },
      },
    });
    soleScheduleId = sched.id;

    const delBlocked = await request(app)
      .delete(`/api/v1/admin/groups/${groupAId}`)
      .set("x-test-role", "ADMIN");

    expect(delBlocked.status).toBe(409);
    expect(delBlocked.body.error.code).toBe("CONFLICT");
    expect(delBlocked.body.error.message).toContain("Jadwal Khusus Lobi");

    // Tambahkan grup kedua pada jadwal tersebut -> groupB boleh dihapus karena bukan satu-satunya target
    const resB = await request(app)
      .post("/api/v1/admin/groups")
      .set("x-test-role", "ADMIN")
      .send({ name: `Grup Cadangan ${Date.now()}`, priority: 5 });
    groupBId = resB.body.data.id;

    await prisma.scheduleTarget.create({
      data: { scheduleId: soleScheduleId, groupId: groupBId },
    });

    const delAllowed = await request(app)
      .delete(`/api/v1/admin/groups/${groupBId}`)
      .set("x-test-role", "ADMIN");

    expect(delAllowed.status).toBe(200);
    expect(delAllowed.body.data.deleted).toBe(true);
    groupBId = "";
  });
});
