import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/prisma.js";

describe("TASK-03: Playlist Berurutan (Ordering, Versioning, Default)", () => {
  let media1Id: string;
  let media2Id: string;
  let playlist1Id: string;
  let playlist2Id: string;

  beforeAll(async () => {
    // Siapkan 2 media dummy
    const m1 = await prisma.media.create({
      data: {
        title: "Media Playlist Test 1",
        type: "TEXT",
        filename: "test1.txt",
        mimeType: "text/plain",
        sizeBytes: 10,
        sha256: `test_sha1_${Date.now()}`,
        storagePath: "/dummy/path1",
        textContent: "Konten 1",
        createdBy: "user_test",
      },
    });
    const m2 = await prisma.media.create({
      data: {
        title: "Media Playlist Test 2",
        type: "TEXT",
        filename: "test2.txt",
        mimeType: "text/plain",
        sizeBytes: 10,
        sha256: `test_sha2_${Date.now()}`,
        storagePath: "/dummy/path2",
        textContent: "Konten 2",
        createdBy: "user_test",
      },
    });
    media1Id = m1.id;
    media2Id = m2.id;
  });

  afterAll(async () => {
    if (playlist1Id) await prisma.playlist.delete({ where: { id: playlist1Id } }).catch(() => {});
    if (playlist2Id) await prisma.playlist.delete({ where: { id: playlist2Id } }).catch(() => {});
    if (media1Id) await prisma.media.delete({ where: { id: media1Id } }).catch(() => {});
    if (media2Id) await prisma.media.delete({ where: { id: media2Id } }).catch(() => {});
    await prisma.$disconnect();
  });

  it("POST /api/v1/admin/playlists -> 201 Created dengan version 1", async () => {
    const res = await request(app)
      .post("/api/v1/admin/playlists")
      .set("x-test-role", "OPERATOR")
      .send({
        name: "Playlist Utama Piket",
        is_default: false,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.version).toBe(1);
    expect(res.body.data.is_default).toBe(false);
    playlist1Id = res.body.data.id;
  });

  it("POST /api/v1/admin/playlists dengan is_default true -> hanya satu default aktif", async () => {
    const res = await request(app)
      .post("/api/v1/admin/playlists")
      .set("x-test-role", "OPERATOR")
      .send({
        name: "Playlist Cadangan Default",
        is_default: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.is_default).toBe(true);
    playlist2Id = res.body.data.id;

    // Set playlist1Id menjadi default
    await request(app)
      .patch(`/api/v1/admin/playlists/${playlist1Id}/default`)
      .set("x-test-role", "OPERATOR")
      .send({ is_default: true });

    // Periksa bahwa playlist2Id otomatis berubah menjadi false (DEC-016)
    const p2 = await prisma.playlist.findUnique({ where: { id: playlist2Id } });
    expect(p2?.isDefault).toBe(false);

    const p1 = await prisma.playlist.findUnique({ where: { id: playlist1Id } });
    expect(p1?.isDefault).toBe(true);
  });

  it("PUT /api/v1/admin/playlists/:id/items -> 409 CONFLICT jika posisi duplikat", async () => {
    const res = await request(app)
      .put(`/api/v1/admin/playlists/${playlist1Id}/items`)
      .set("x-test-role", "OPERATOR")
      .send({
        items: [
          { media_id: media1Id, position: 1, duration_sec: 15 },
          { media_id: media2Id, position: 1, duration_sec: 20 }, // Posisi sama!
        ],
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("PUT /api/v1/admin/playlists/:id/items -> 200 OK dan version naik", async () => {
    const res = await request(app)
      .put(`/api/v1/admin/playlists/${playlist1Id}/items`)
      .set("x-test-role", "OPERATOR")
      .send({
        items: [
          { media_id: media1Id, position: 1, duration_sec: 15 },
          { media_id: media2Id, position: 2, duration_sec: 30 },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.data.version).toBe(2); // Naik dari 1 ke 2
    expect(res.body.data.items.length).toBe(2);

    // Update kedua kali
    const res2 = await request(app)
      .put(`/api/v1/admin/playlists/${playlist1Id}/items`)
      .set("x-test-role", "OPERATOR")
      .send({
        items: [
          { media_id: media2Id, position: 1, duration_sec: 45 },
          { media_id: media1Id, position: 2, duration_sec: 10 },
        ],
      });

    expect(res2.status).toBe(200);
    expect(res2.body.data.version).toBe(3); // Naik lagi ke 3
  });

  it("GET /api/v1/admin/playlists/:id -> 200 OK dengan urutan media", async () => {
    const res = await request(app)
      .get(`/api/v1/admin/playlists/${playlist1Id}`)
      .set("x-test-role", "OPERATOR");

    expect(res.status).toBe(200);
    expect(res.body.data.items[0].media.id).toBe(media2Id);
    expect(res.body.data.items[0].position).toBe(1);
    expect(res.body.data.items[0].duration_sec).toBe(45);
  });

  it("DELETE /api/v1/admin/playlists/:id -> 200 Deleted", async () => {
    const res = await request(app)
      .delete(`/api/v1/admin/playlists/${playlist2Id}`)
      .set("x-test-role", "ADMIN");

    expect(res.status).toBe(200);
    expect(res.body.data.deleted).toBe(true);
    playlist2Id = "";
  });
});
