import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import { app } from "../src/app.js";
import { prisma } from "../src/prisma.js";

describe("TASK-10 & TASK-12: Manifest v2, Adapter v1, Heartbeat, & Player Version", () => {
  const rawTokenA = "sinkro_dt_" + crypto.randomBytes(24).toString("hex");
  const hashTokenA = crypto.createHash("sha256").update(rawTokenA).digest("hex");

  const rawTokenB = "sinkro_dt_" + crypto.randomBytes(24).toString("hex");
  const hashTokenB = crypto.createHash("sha256").update(rawTokenB).digest("hex");

  let clientAId: string;
  let clientBId: string;
  let groupAId: string;
  let mediaId: string;
  let playlistGroupAId: string;
  let playlistDefaultGroupAId: string;
  let scheduleGroupAId: string;
  let previousMinVersion: string | undefined;

  beforeAll(async () => {
    previousMinVersion = process.env.MIN_PLAYER_VERSION;
    process.env.MIN_PLAYER_VERSION = "2.0.0";

    const [cA, cB, media] = await Promise.all([
      prisma.client.create({
        data: {
          deviceFingerprint: `mv2_fp_a_${Date.now()}`,
          deviceName: "TV Lobi v2",
          appVersion: "1.0.0",
          status: "APPROVED",
          tokenHash: hashTokenA,
          lastSeenAt: new Date(Date.now() - 60000),
        },
      }),
      prisma.client.create({
        data: {
          deviceFingerprint: `mv2_fp_b_${Date.now()}`,
          deviceName: "TV Luar Grup v2",
          appVersion: "1.0.0",
          status: "APPROVED",
          tokenHash: hashTokenB,
          lastSeenAt: new Date(Date.now() - 60000),
        },
      }),
      prisma.media.create({
        data: {
          title: "Media Grup Lobi",
          type: "TEXT",
          filename: "lobi.txt",
          mimeType: "text/plain",
          sizeBytes: 12,
          sha256: `sha_mv2_${Date.now()}`,
          storagePath: "/dummy/lobi.txt",
          textContent: "Selamat Datang di Lobi",
          createdBy: "user_test",
        },
      }),
    ]);

    clientAId = cA.id;
    clientBId = cB.id;
    mediaId = media.id;

    const plGroup = await prisma.playlist.create({
      data: {
        name: "Playlist Jadwal Lobi",
        version: 1,
        items: {
          create: { mediaId, position: 1, durationSec: 15 },
        },
      },
    });
    playlistGroupAId = plGroup.id;

    const plDefGroup = await prisma.playlist.create({
      data: {
        name: "Playlist Default Lobi",
        version: 1,
        items: {
          create: { mediaId, position: 1, durationSec: 25 },
        },
      },
    });
    playlistDefaultGroupAId = plDefGroup.id;

    const grp = await prisma.clientGroup.create({
      data: {
        name: `Grup Lobi MV2 ${Date.now()}`,
        priority: 50,
        defaultPlaylistId: playlistDefaultGroupAId,
        members: {
          create: [{ clientId: clientAId }],
        },
      },
    });
    groupAId = grp.id;

    const sched = await prisma.schedule.create({
      data: {
        name: "Jadwal Eksklusif Lobi",
        playlistId: playlistGroupAId,
        startAt: new Date(Date.now() - 60000),
        endAt: new Date(Date.now() + 3600000),
        priority: 999,
        isActive: true,
        targetAll: false,
        targets: {
          create: [{ groupId: groupAId }],
        },
      },
    });
    scheduleGroupAId = sched.id;
  });

  afterAll(async () => {
    if (previousMinVersion === undefined) {
      delete process.env.MIN_PLAYER_VERSION;
    } else {
      process.env.MIN_PLAYER_VERSION = previousMinVersion;
    }

    if (scheduleGroupAId) await prisma.schedule.delete({ where: { id: scheduleGroupAId } }).catch(() => {});
    if (groupAId) await prisma.clientGroup.delete({ where: { id: groupAId } }).catch(() => {});
    if (playlistGroupAId) await prisma.playlist.delete({ where: { id: playlistGroupAId } }).catch(() => {});
    if (playlistDefaultGroupAId) await prisma.playlist.delete({ where: { id: playlistDefaultGroupAId } }).catch(() => {});
    if (mediaId) await prisma.media.delete({ where: { id: mediaId } }).catch(() => {});
    if (clientAId) await prisma.client.delete({ where: { id: clientAId } }).catch(() => {});
    if (clientBId) await prisma.client.delete({ where: { id: clientBId } }).catch(() => {});
    await prisma.$disconnect();
  });

  it("GET /api/v2/client/manifest tanpa token -> 401 UNAUTHORIZED", async () => {
    const res = await request(app).get("/api/v2/client/manifest");
    expect(res.status).toBe(401);
  });

  it("TV di Grup A menerima slot jadwal Grup A, server_time, min_player_version, dan menyimpan X-Player-Version", async () => {
    const resA = await request(app)
      .get("/api/v2/client/manifest")
      .set("X-Client-Token", rawTokenA)
      .set("X-Player-Version", "2.0.0");

    expect(resA.status).toBe(200);
    expect(resA.body.data.unchanged).toBe(false);
    expect(resA.body.data.server_time).toBeDefined();
    expect(resA.body.data.min_player_version).toBe("2.0.0");
    expect(resA.body.data.slots.some((s: any) => s.schedule_id === scheduleGroupAId)).toBe(true);
    expect(resA.body.data.playlists[playlistGroupAId]).toBeDefined();
    expect(resA.body.data.playlists[playlistDefaultGroupAId]).toBeDefined();

    // TV B di luar grup TIDAK menerima jadwal Grup A
    const resB = await request(app)
      .get("/api/v2/client/manifest")
      .set("X-Client-Token", rawTokenB);

    expect(resB.status).toBe(200);
    expect(resB.body.data.slots.some((s: any) => s.schedule_id === scheduleGroupAId)).toBe(false);

    // Cek GET /api/v1/admin/clients: TV A v2.0.0 -> needs_update false, TV B v1.0.0 -> needs_update true
    const clientsRes = await request(app)
      .get("/api/v1/admin/clients")
      .set("x-test-role", "ADMIN");

    expect(clientsRes.status).toBe(200);
    const foundA = clientsRes.body.data.find((c: any) => c.id === clientAId);
    const foundB = clientsRes.body.data.find((c: any) => c.id === clientBId);
    expect(foundA.app_version).toBe("2.0.0");
    expect(foundA.needs_update).toBe(false);
    expect(foundA.groups.some((g: any) => g.id === groupAId)).toBe(true);
    expect(foundB.needs_update).toBe(true);

    // Polling ulang dengan hash sama -> unchanged: true
    const hashA = resA.body.data.manifest_version;
    const resUnchanged = await request(app)
      .get(`/api/v2/client/manifest?since=${hashA}`)
      .set("X-Client-Token", rawTokenA);

    expect(resUnchanged.status).toBe(200);
    expect(resUnchanged.body.data.unchanged).toBe(true);
    expect(resUnchanged.body.data.slots).toBeUndefined();

    // Jika TV B dimasukkan ke Grup A, hash manifest TV B berubah
    const hashBBefore = resB.body.data.manifest_version;
    await prisma.clientGroupMember.create({
      data: { clientId: clientBId, groupId: groupAId },
    });

    const resBAfter = await request(app)
      .get(`/api/v2/client/manifest?since=${hashBBefore}`)
      .set("X-Client-Token", rawTokenB);

    expect(resBAfter.status).toBe(200);
    expect(resBAfter.body.data.unchanged).toBe(false);
    expect(resBAfter.body.data.manifest_version).not.toBe(hashBBefore);
  });

  it("Adapter GET /api/v1/client/manifest untuk TV bergrup mengembalikan playlist grup", async () => {
    const resV1 = await request(app)
      .get("/api/v1/client/manifest")
      .set("X-Client-Token", rawTokenA);

    expect(resV1.status).toBe(200);
    expect(resV1.body.data.schedule_id).toBe(scheduleGroupAId);
    expect(resV1.body.data.playlist_id).toBe(playlistGroupAId);
    expect(resV1.body.data.items).toHaveLength(1);
  });

  it("POST /api/v1/client/heartbeat -> 204 No Content dan memperbarui lastSeenAt", async () => {
    const before = await prisma.client.findUnique({ where: { id: clientAId } });
    await new Promise((r) => setTimeout(r, 15));

    const res = await request(app)
      .post("/api/v1/client/heartbeat")
      .set("X-Client-Token", rawTokenA);

    expect(res.status).toBe(204);
    const after = await prisma.client.findUnique({ where: { id: clientAId } });
    expect(after!.lastSeenAt!.getTime()).toBeGreaterThan(before!.lastSeenAt!.getTime());
  });
});
