import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/prisma.js";
import { resolveActiveSchedule, type ScheduleEntity } from "@sinkro/shared";

describe("TASK-04: Jadwal Tayang Otomatis (Evaluator & CRUD)", () => {
  let testPlaylistId: string;
  let testScheduleId: string;

  beforeAll(async () => {
    const pl = await prisma.playlist.create({
      data: {
        name: "Playlist Jadwal Test",
        version: 1,
      },
    });
    testPlaylistId = pl.id;
  });

  afterAll(async () => {
    if (testScheduleId) {
      await prisma.schedule.delete({ where: { id: testScheduleId } }).catch(() => {});
    }
    if (testPlaylistId) {
      await prisma.playlist.delete({ where: { id: testPlaylistId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  describe("Unit Test: resolveActiveSchedule (DEC-015)", () => {
    const baseDate = new Date("2026-11-20T08:00:00Z");

    it("Dua jadwal overlap -> prioritas lebih tinggi menang (DEC-015)", () => {
      const s1: ScheduleEntity = {
        id: "s1",
        name: "Prioritas Rendah",
        playlistId: "p1",
        startAt: "2026-11-20T06:00:00Z",
        endAt: "2026-11-20T12:00:00Z",
        priority: 5,
        isActive: true,
        createdAt: "2026-11-19T10:00:00Z",
      };

      const s2: ScheduleEntity = {
        id: "s2",
        name: "Prioritas Tinggi",
        playlistId: "p2",
        startAt: "2026-11-20T07:00:00Z",
        endAt: "2026-11-20T10:00:00Z",
        priority: 15,
        isActive: true,
        createdAt: "2026-11-19T11:00:00Z",
      };

      const winner = resolveActiveSchedule([s1, s2], baseDate);
      expect(winner?.id).toBe("s2");
    });

    it("Tie-break prioritas sama -> start_at paling baru menang", () => {
      const s1: ScheduleEntity = {
        id: "s1",
        name: "Mulai Lebih Pagi",
        playlistId: "p1",
        startAt: "2026-11-20T06:00:00Z",
        endAt: "2026-11-20T12:00:00Z",
        priority: 10,
        isActive: true,
        createdAt: "2026-11-19T10:00:00Z",
      };

      const s2: ScheduleEntity = {
        id: "s2",
        name: "Mulai Lebih Siang",
        playlistId: "p2",
        startAt: "2026-11-20T07:30:00Z",
        endAt: "2026-11-20T11:00:00Z",
        priority: 10, // Prioritas sama
        isActive: true,
        createdAt: "2026-11-19T10:00:00Z",
      };

      const winner = resolveActiveSchedule([s1, s2], baseDate);
      expect(winner?.id).toBe("s2");
    });

    it("Tie-break prioritas & start_at sama -> created_at paling baru menang", () => {
      const s1: ScheduleEntity = {
        id: "s1",
        name: "Dibuat Kemarin",
        playlistId: "p1",
        startAt: "2026-11-20T07:00:00Z",
        endAt: "2026-11-20T12:00:00Z",
        priority: 10,
        isActive: true,
        createdAt: "2026-11-19T08:00:00Z",
      };

      const s2: ScheduleEntity = {
        id: "s2",
        name: "Dibuat Hari Ini",
        playlistId: "p2",
        startAt: "2026-11-20T07:00:00Z",
        endAt: "2026-11-20T12:00:00Z",
        priority: 10,
        isActive: true,
        createdAt: "2026-11-20T06:00:00Z", // Dibuat lebih baru
      };

      const winner = resolveActiveSchedule([s1, s2], baseDate);
      expect(winner?.id).toBe("s2");
    });

    it("Jadwal dengan end_at kosong (null) -> tayang tanpa batas akhir", () => {
      const s1: ScheduleEntity = {
        id: "s1",
        name: "Jadwal Terus Menerus",
        playlistId: "p1",
        startAt: "2026-11-20T05:00:00Z",
        endAt: null, // Nullable (DEC-015)
        priority: 0,
        isActive: true,
        createdAt: "2026-11-19T08:00:00Z",
      };

      const farFuture = new Date("2026-12-31T23:59:59Z");
      const winner = resolveActiveSchedule([s1], farFuture);
      expect(winner?.id).toBe("s1");
    });

    it("Batas waktu tepat: aktif pada start_at, nonaktif tepat pada end_at", () => {
      const s1: ScheduleEntity = {
        id: "s1",
        name: "Jadwal Presisi",
        playlistId: "p1",
        startAt: "2026-11-20T08:00:00Z",
        endAt: "2026-11-20T09:00:00Z",
        priority: 1,
        isActive: true,
        createdAt: "2026-11-19T08:00:00Z",
      };

      // Tepat saat start_at
      expect(resolveActiveSchedule([s1], new Date("2026-11-20T08:00:00Z"))?.id).toBe("s1");
      // Satu detik sebelum end_at
      expect(resolveActiveSchedule([s1], new Date("2026-11-20T08:59:59Z"))?.id).toBe("s1");
      // Tepat pada end_at -> sudah tidak aktif
      expect(resolveActiveSchedule([s1], new Date("2026-11-20T09:00:00Z"))).toBeNull();
    });
  });

  describe("Integration Test: API Jadwal", () => {
    it("POST /api/v1/admin/schedules -> 400 VALIDATION_ERROR jika end_at <= start_at", async () => {
      const res = await request(app)
        .post("/api/v1/admin/schedules")
        .set("x-test-role", "OPERATOR")
        .send({
          name: "Jadwal Waktu Terbalik",
          playlist_id: testPlaylistId,
          start_at: "2026-11-20T10:00:00Z",
          end_at: "2026-11-20T08:00:00Z",
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("POST /api/v1/admin/schedules -> 201 Created jadwal valid", async () => {
      const res = await request(app)
        .post("/api/v1/admin/schedules")
        .set("x-test-role", "OPERATOR")
        .send({
          name: "Jadwal Piket Siang",
          playlist_id: testPlaylistId,
          start_at: new Date(Date.now() - 3600000).toISOString(), // 1 jam lalu
          end_at: new Date(Date.now() + 3600000).toISOString(),   // 1 jam ke depan
          priority: 99, // Prioritas tinggi agar tidak bentrok dengan jadwal test file lain
          is_active: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.priority).toBe(99);
      testScheduleId = res.body.data.id;
    });

    it("GET /api/v1/admin/schedules/active -> 200 OK menemukan jadwal aktif", async () => {
      const res = await request(app)
        .get("/api/v1/admin/schedules/active")
        .set("x-test-role", "OPERATOR");

      expect(res.status).toBe(200);
      expect(res.body.data.mode).toBe("SCHEDULED");
      expect(res.body.data.schedule.id).toBe(testScheduleId);
      expect(res.body.data.playlist.id).toBe(testPlaylistId);
    });

    it("PATCH /api/v1/admin/schedules/:id -> 200 OK nonaktifkan jadwal", async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/schedules/${testScheduleId}`)
        .set("x-test-role", "OPERATOR")
        .send({ is_active: false });

      expect(res.status).toBe(200);
      expect(res.body.data.is_active).toBe(false);
    });

    it("POST /api/v1/admin/schedules -> 400 VALIDATION_ERROR jika target_all=false tanpa group_ids", async () => {
      const res = await request(app)
        .post("/api/v1/admin/schedules")
        .set("x-test-role", "OPERATOR")
        .send({
          name: "Jadwal Tanpa Grup",
          playlist_id: testPlaylistId,
          start_at: new Date(Date.now() - 60000).toISOString(),
          end_at: new Date(Date.now() + 3600000).toISOString(),
          target_all: false,
          group_ids: [],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("POST /api/v1/admin/schedules -> 404 NOT_FOUND jika group_ids berisi grup yang tidak dikenal", async () => {
      const res = await request(app)
        .post("/api/v1/admin/schedules")
        .set("x-test-role", "OPERATOR")
        .send({
          name: "Jadwal Grup Fiktif",
          playlist_id: testPlaylistId,
          start_at: new Date(Date.now() - 60000).toISOString(),
          end_at: new Date(Date.now() + 3600000).toISOString(),
          target_all: false,
          group_ids: ["00000000-0000-4000-8000-000000000099"],
        });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    });

    it("DELETE /api/v1/admin/schedules/:id -> 200 OK hapus jadwal", async () => {
      const res = await request(app)
        .delete(`/api/v1/admin/schedules/${testScheduleId}`)
        .set("x-test-role", "OPERATOR");

      expect(res.status).toBe(200);
      expect(res.body.data.deleted).toBe(true);
      testScheduleId = "";
    });
  });
});
