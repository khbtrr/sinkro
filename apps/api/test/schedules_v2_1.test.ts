import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import { app } from "../src/app.js";
import { prisma } from "../src/prisma.js";

describe("TASK-14: Integration Test Jadwal Berulang, Timeline Mingguan, Preview, & Manifest v2", () => {
  const rawToken = "sinkro_dt_" + crypto.randomBytes(24).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

  let clientId: string;
  let groupId: string;
  let mediaId: string;
  let plGroupId: string;
  let plGlobalId: string;
  let schedGroupWeeklyId: string;
  let schedGlobalWeeklyId: string;
  let schedConvertibleId: string;

  beforeAll(async () => {
    const [client, media] = await Promise.all([
      prisma.client.create({
        data: {
          deviceFingerprint: `v21_test_fp_${Date.now()}`,
          deviceName: "TV Lobi 2.1",
          appVersion: "2.0.0",
          status: "APPROVED",
          tokenHash,
          lastSeenAt: new Date(),
        },
      }),
      prisma.media.create({
        data: {
          title: "Slide Jadwal Berulang",
          type: "TEXT",
          filename: "rutin.txt",
          mimeType: "text/plain",
          sizeBytes: 18,
          sha256: `sha_v21_${Date.now()}`,
          storagePath: "/dummy/rutin.txt",
          textContent: "Informasi Rutin Harian",
          createdBy: "user_test",
        },
      }),
    ]);
    clientId = client.id;
    mediaId = media.id;

    const [plGroup, plGlobal] = await Promise.all([
      prisma.playlist.create({
        data: {
          name: "Playlist Rutin Lobi",
          version: 1,
          items: { create: { mediaId, position: 1, durationSec: 20 } },
        },
      }),
      prisma.playlist.create({
        data: {
          name: "Playlist Rutin Global",
          version: 1,
          items: { create: { mediaId, position: 1, durationSec: 25 } },
        },
      }),
    ]);
    plGroupId = plGroup.id;
    plGlobalId = plGlobal.id;

    const grp = await prisma.clientGroup.create({
      data: {
        name: `Lobi 2.1 ${Date.now()}`,
        priority: 30,
        members: { create: [{ clientId }] },
      },
    });
    groupId = grp.id;
  });

  afterAll(async () => {
    for (const id of [schedGroupWeeklyId, schedGlobalWeeklyId, schedConvertibleId]) {
      if (id) await prisma.schedule.delete({ where: { id } }).catch(() => {});
    }
    if (groupId) await prisma.clientGroup.delete({ where: { id: groupId } }).catch(() => {});
    if (plGroupId) await prisma.playlist.delete({ where: { id: plGroupId } }).catch(() => {});
    if (plGlobalId) await prisma.playlist.delete({ where: { id: plGlobalId } }).catch(() => {});
    if (mediaId) await prisma.media.delete({ where: { id: mediaId } }).catch(() => {});
    if (clientId) await prisma.client.delete({ where: { id: clientId } }).catch(() => {});
    await prisma.$disconnect();
  });

  it("POST /api/v1/admin/schedules menolak WEEKLY lintas tengah malam dengan 400 VALIDATION_ERROR", async () => {
    const res = await request(app)
      .post("/api/v1/admin/schedules")
      .set("x-test-role", "OPERATOR")
      .send({
        name: "Rutin Lintas Malam",
        playlist_id: plGlobalId,
        schedule_type: "WEEKLY",
        days_of_week: [1, 2, 3],
        daily_start_time: "22:00",
        daily_end_time: "02:00",
        target_all: true,
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /api/v1/admin/schedules membuat jadwal WEEKLY grup & global, lalu muncul di manifest v2", async () => {
    const resGlobal = await request(app)
      .post("/api/v1/admin/schedules")
      .set("x-test-role", "OPERATOR")
      .send({
        name: "Siaran Harian Global",
        playlist_id: plGlobalId,
        schedule_type: "WEEKLY",
        days_of_week: [1, 2, 3, 4, 5, 6, 7],
        daily_start_time: "06:00",
        daily_end_time: "24:00",
        priority: 100,
        target_all: true,
      });
    expect(resGlobal.status).toBe(201);
    expect(resGlobal.body.data.schedule_type).toBe("WEEKLY");
    expect(resGlobal.body.data.daily_end_time).toBe("24:00");
    schedGlobalWeeklyId = resGlobal.body.data.id;

    const resGroup = await request(app)
      .post("/api/v1/admin/schedules")
      .set("x-test-role", "OPERATOR")
      .send({
        name: "Siaran Pagi Lobi",
        playlist_id: plGroupId,
        schedule_type: "WEEKLY",
        days_of_week: [1, 2, 3, 4, 5, 6, 7],
        daily_start_time: "08:00",
        daily_end_time: "10:00",
        priority: 100,
        target_all: false,
        group_ids: [groupId],
      });
    expect(resGroup.status).toBe(201);
    schedGroupWeeklyId = resGroup.body.data.id;

    // Manifest v2 untuk TV anggota grup wajib memuat slot hasil ekspansi kedua jadwal
    const mRes = await request(app)
      .get("/api/v2/client/manifest")
      .set("X-Client-Token", rawToken);

    expect(mRes.status).toBe(200);
    expect(mRes.body.data.slots.some((s: any) => s.schedule_id === schedGroupWeeklyId)).toBe(true);
    expect(mRes.body.data.slots.some((s: any) => s.schedule_id === schedGlobalWeeklyId)).toBe(true);
  });

  it("GET /api/v1/admin/schedules/timeline mengembalikan 7 hari dan mencatat konflik tertimpa", async () => {
    const res = await request(app)
      .get(`/api/v1/admin/schedules/timeline?week=2026-12-03&group_id=${groupId}`)
      .set("x-test-role", "OPERATOR");

    expect(res.status).toBe(200);
    expect(res.body.data.week_start).toBe("2026-11-30");
    expect(res.body.data.week_end).toBe("2026-12-06");
    expect(res.body.data.days).toHaveLength(7);

    // Di jam 08:00-10:00 WIB (480-600), jadwal grup menang dan jadwal global tercatat tertimpa
    const thursday = res.body.data.days[3];
    const winningBlock = thursday.blocks.find(
      (b: any) => b.start_minute === 480 && b.end_minute === 600
    );
    expect(winningBlock).toBeDefined();
    expect(winningBlock.winner.schedule_id).toBe(schedGroupWeeklyId);
    expect(
      winningBlock.overridden.some((o: any) => o.schedule_id === schedGlobalWeeklyId)
    ).toBe(true);
  });

  it("GET /api/v1/admin/schedules/preview mengevaluasi target client_id dan group_id beserta alasan kalah", async () => {
    // 2026-12-03 09:00 WIB = 2026-12-03T02:00:00Z
    const res = await request(app)
      .get(
        `/api/v1/admin/schedules/preview?at=2026-12-03T02:00:00Z&client_id=${clientId}`
      )
      .set("x-test-role", "OPERATOR");

    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe("SCHEDULE");
    expect(res.body.data.winner_schedule.schedule_id).toBe(schedGroupWeeklyId);
    expect(res.body.data.playlist.items).toHaveLength(1);
    const loser = res.body.data.overridden_schedules.find(
      (o: any) => o.schedule_id === schedGlobalWeeklyId
    );
    expect(loser).toBeDefined();
    expect(loser.reason).toContain("spesifik grup");
  });

  it("PATCH /api/v1/admin/schedules/:id mengonversi ONCE <-> WEEKLY dan membersihkan kolom lama", async () => {
    const createOnce = await request(app)
      .post("/api/v1/admin/schedules")
      .set("x-test-role", "OPERATOR")
      .send({
        name: "Jadwal Konversi",
        playlist_id: plGlobalId,
        schedule_type: "ONCE",
        start_at: "2026-12-05T01:00:00Z",
        end_at: "2026-12-05T03:00:00Z",
        priority: 5,
      });
    expect(createOnce.status).toBe(201);
    schedConvertibleId = createOnce.body.data.id;

    // Konversi ONCE -> WEEKLY
    const toWeekly = await request(app)
      .patch(`/api/v1/admin/schedules/${schedConvertibleId}`)
      .set("x-test-role", "OPERATOR")
      .send({
        schedule_type: "WEEKLY",
        days_of_week: [6],
        daily_start_time: "09:00",
        daily_end_time: "11:00",
        valid_from: "2026-12-01",
      });

    expect(toWeekly.status).toBe(200);
    expect(toWeekly.body.data.schedule_type).toBe("WEEKLY");
    expect(toWeekly.body.data.start_at).toBeNull();
    expect(toWeekly.body.data.end_at).toBeNull();
    expect(toWeekly.body.data.days_of_week).toEqual([6]);

    // Konversi balik WEEKLY -> ONCE
    const toOnce = await request(app)
      .patch(`/api/v1/admin/schedules/${schedConvertibleId}`)
      .set("x-test-role", "OPERATOR")
      .send({
        schedule_type: "ONCE",
        start_at: "2026-12-06T02:00:00Z",
        end_at: null,
      });

    expect(toOnce.status).toBe(200);
    expect(toOnce.body.data.schedule_type).toBe("ONCE");
    expect(toOnce.body.data.days_of_week).toEqual([]);
    expect(toOnce.body.data.daily_start_time).toBeNull();
    expect(toOnce.body.data.valid_from).toBeNull();
  });
});
