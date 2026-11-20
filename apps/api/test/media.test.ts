import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/prisma.js";
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";

// Helper membuat binary ZIP buffer sederhana di memori
function createSimpleZip(entries: Array<{ name: string; content: string }>): Buffer {
  const localHeaders: Buffer[] = [];
  const centralHeaders: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const dataBuf = Buffer.from(entry.content, "utf8");
    const crc = zlib.crc32(dataBuf);

    // Local file header (30 bytes + name + data)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4);         // version needed
    localHeader.writeUInt16LE(0, 6);          // flags
    localHeader.writeUInt16LE(0, 8);          // compression (0 = store)
    localHeader.writeUInt16LE(0, 10);         // time
    localHeader.writeUInt16LE(0, 12);         // date
    localHeader.writeUInt32LE(crc, 14);       // crc32
    localHeader.writeUInt32LE(dataBuf.length, 18); // compressed size
    localHeader.writeUInt32LE(dataBuf.length, 22); // uncompressed size
    localHeader.writeUInt16LE(nameBuf.length, 26); // filename length
    localHeader.writeUInt16LE(0, 28);         // extra length

    const localChunk = Buffer.concat([localHeader, nameBuf, dataBuf]);
    localHeaders.push(localChunk);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4);          // version made by
    centralHeader.writeUInt16LE(20, 6);          // version needed
    centralHeader.writeUInt16LE(0, 8);           // flags
    centralHeader.writeUInt16LE(0, 10);          // compression
    centralHeader.writeUInt16LE(0, 12);          // time
    centralHeader.writeUInt16LE(0, 14);          // date
    centralHeader.writeUInt32LE(crc, 16);        // crc32
    centralHeader.writeUInt32LE(dataBuf.length, 20); // compressed size
    centralHeader.writeUInt32LE(dataBuf.length, 24); // uncompressed size
    centralHeader.writeUInt16LE(nameBuf.length, 28); // filename length
    centralHeader.writeUInt16LE(0, 30);          // extra length
    centralHeader.writeUInt16LE(0, 32);          // comment length
    centralHeader.writeUInt16LE(0, 34);          // disk start
    centralHeader.writeUInt16LE(0, 36);          // internal attrs
    centralHeader.writeUInt32LE(0, 38);          // external attrs
    centralHeader.writeUInt32LE(offset, 42);     // relative offset of local header

    centralHeaders.push(Buffer.concat([centralHeader, nameBuf]));
    offset += localChunk.length;
  }

  const localData = Buffer.concat(localHeaders);
  const centralData = Buffer.concat(centralHeaders);

  // End of central directory record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // signature
  eocd.writeUInt16LE(0, 4);          // disk number
  eocd.writeUInt16LE(0, 6);          // central dir disk
  eocd.writeUInt16LE(entries.length, 8); // entries on this disk
  eocd.writeUInt16LE(entries.length, 10); // total entries
  eocd.writeUInt32LE(centralData.length, 12); // central dir size
  eocd.writeUInt32LE(localData.length, 16);   // central dir offset
  eocd.writeUInt16LE(0, 20);          // comment length

  return Buffer.concat([localData, centralData, eocd]);
}

describe("TASK-02: Manajemen Media (Video, Image, Text, HTML, Disk)", () => {
  const png1x1 = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64"
  );

  let createdTextMediaId: string;
  let createdImageMediaId: string;
  let createdHtmlMediaId: string;

  afterAll(async () => {
    // Bersihkan media testing
    if (createdTextMediaId) {
      await prisma.media.delete({ where: { id: createdTextMediaId } }).catch(() => {});
    }
    if (createdImageMediaId) {
      await prisma.media.delete({ where: { id: createdImageMediaId } }).catch(() => {});
    }
    if (createdHtmlMediaId) {
      await prisma.media.delete({ where: { id: createdHtmlMediaId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  it("POST /api/v1/admin/media/text -> 201 Created teks pengumuman", async () => {
    const res = await request(app)
      .post("/api/v1/admin/media/text")
      .set("x-test-role", "OPERATOR")
      .send({
        title: "Pengumuman Piket Malam",
        content: "Petugas piket malam wajib melakukan serah terima pada pukul 20:00 WIB.",
      });

    expect(res.status).toBe(201);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.type).toBe("TEXT");
    expect(res.body.data.sha256).toBeDefined();
    createdTextMediaId = res.body.data.id;
  });

  it("POST /api/v1/admin/media/text -> 409 CONFLICT jika teks identik (dedup sha256)", async () => {
    const res = await request(app)
      .post("/api/v1/admin/media/text")
      .set("x-test-role", "OPERATOR")
      .send({
        title: "Pengumuman Duplikat",
        content: "Petugas piket malam wajib melakukan serah terima pada pukul 20:00 WIB.",
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
    expect(res.body.error.details.existing_id).toBe(createdTextMediaId);
  });

  it("POST /api/v1/admin/media -> 400 VALIDATION_ERROR jika mengunggah file teks dengan ekstensi .mp4", async () => {
    const res = await request(app)
      .post("/api/v1/admin/media")
      .set("x-test-role", "OPERATOR")
      .field("title", "Video Palsu")
      .field("type", "VIDEO")
      .attach("file", Buffer.from("Ini berkas teks biasa bukan mp4", "utf8"), "video_palsu.mp4");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.message).toContain("MP4");
  });

  it("POST /api/v1/admin/media -> 201 Created untuk berkas gambar PNG valid", async () => {
    const res = await request(app)
      .post("/api/v1/admin/media")
      .set("x-test-role", "OPERATOR")
      .field("title", "Banner Meja Piket")
      .field("type", "IMAGE")
      .attach("file", png1x1, "banner.png");

    expect(res.status).toBe(201);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.type).toBe("IMAGE");
    expect(res.body.data.mime_type).toBe("image/png");
    createdImageMediaId = res.body.data.id;
  });

  it("POST /api/v1/admin/media -> 409 CONFLICT untuk berkas gambar duplikat", async () => {
    const res = await request(app)
      .post("/api/v1/admin/media")
      .set("x-test-role", "OPERATOR")
      .field("title", "Banner Gambar Sama")
      .field("type", "IMAGE")
      .attach("file", png1x1, "banner_copy.png");

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
    expect(res.body.error.details.existing_id).toBe(createdImageMediaId);
  });

  it("POST /api/v1/admin/media -> 400 VALIDATION_ERROR jika ZIP HTML tidak memiliki index.html di root", async () => {
    const zipNoIndex = createSimpleZip([
      { name: "style.css", content: "body { color: red; }" },
      { name: "sub/index.html", content: "<html><body>sub</body></html>" },
    ]);

    const res = await request(app)
      .post("/api/v1/admin/media")
      .set("x-test-role", "OPERATOR")
      .field("title", "HTML Tanpa Root Index")
      .field("type", "HTML")
      .attach("file", zipNoIndex, "no_root.zip");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.message).toContain("index.html");
  });

  it("POST /api/v1/admin/media -> 400 VALIDATION_ERROR jika ZIP HTML mengandung path traversal (anti zip-slip)", async () => {
    const zipMalicious = createSimpleZip([
      { name: "../evil.txt", content: "malicious code" },
      { name: "index.html", content: "<html><body>ok</body></html>" },
    ]);

    const res = await request(app)
      .post("/api/v1/admin/media")
      .set("x-test-role", "OPERATOR")
      .field("title", "HTML Berbahaya")
      .field("type", "HTML")
      .attach("file", zipMalicious, "evil.zip");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.message).toContain("zip-slip");
  });

  it("POST /api/v1/admin/media -> 201 Created untuk ZIP HTML valid (dengan index.html)", async () => {
    const zipValid = createSimpleZip([
      { name: "index.html", content: "<!DOCTYPE html><html><body><h1>Info Piket</h1></body></html>" },
      { name: "app.js", content: "console.log('running');" },
    ]);

    const res = await request(app)
      .post("/api/v1/admin/media")
      .set("x-test-role", "OPERATOR")
      .field("title", "Dashboard Cuaca Interaktif")
      .field("type", "HTML")
      .attach("file", zipValid, "cuaca.zip");

    expect(res.status).toBe(201);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.type).toBe("HTML");
    createdHtmlMediaId = res.body.data.id;
  });

  it("GET /api/v1/admin/media -> 200 OK dengan paginasi dan filter", async () => {
    const res = await request(app)
      .get("/api/v1/admin/media?type=IMAGE")
      .set("x-test-role", "OPERATOR");

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.some((m: any) => m.id === createdImageMediaId)).toBe(true);
  });

  it("GET /api/v1/client/media/:id/content -> 200 untuk konten TEXT", async () => {
    const res = await request(app).get(`/api/v1/client/media/${createdTextMediaId}/content`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/plain");
    expect(res.text).toContain("Petugas piket malam");
  });

  it("GET /api/v1/client/media/:id/content -> 206 Partial Content dengan Range request", async () => {
    const res = await request(app)
      .get(`/api/v1/client/media/${createdImageMediaId}/content`)
      .set("Range", "bytes=0-10");

    expect(res.status).toBe(206);
    expect(res.headers["content-range"]).toBeDefined();
    expect(res.headers["accept-ranges"]).toBe("bytes");
  });

  it("DELETE /api/v1/admin/media/:id -> 409 CONFLICT jika media masih dipakai di playlist (DEC-017)", async () => {
    // Buat playlist dummy yang memuat createdImageMediaId
    const playlist = await prisma.playlist.create({
      data: {
        name: "Playlist Uji Coba Kunci Hapus",
        items: {
          create: {
            mediaId: createdImageMediaId,
            position: 1,
            durationSec: 30,
          },
        },
      },
    });

    const res = await request(app)
      .delete(`/api/v1/admin/media/${createdImageMediaId}`)
      .set("x-test-role", "ADMIN");

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
    expect(res.body.error.details.playlists).toContain("Playlist Uji Coba Kunci Hapus");

    // Bersihkan playlist dummy
    await prisma.playlist.delete({ where: { id: playlist.id } });
  });

  it("DELETE /api/v1/admin/media/:id -> 200 Deleted saat media tidak terpakai", async () => {
    const res = await request(app)
      .delete(`/api/v1/admin/media/${createdImageMediaId}`)
      .set("x-test-role", "ADMIN");

    expect(res.status).toBe(200);
    expect(res.body.data.deleted).toBe(true);
    createdImageMediaId = ""; // Sudah terhapus
  });

  it("GET /api/v1/admin/system/disk -> 200 OK kapasitas ruang disk (DEC-018)", async () => {
    const res = await request(app)
      .get("/api/v1/admin/system/disk")
      .set("x-test-role", "OPERATOR");

    expect(res.status).toBe(200);
    expect(res.body.data.total_bytes).toBeGreaterThan(0);
    expect(res.body.data.free_percentage).toBeDefined();
    expect(typeof res.body.data.is_low_space).toBe("boolean");
  });
});
