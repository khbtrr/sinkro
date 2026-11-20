import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import { app } from "../src/app.js";
import { prisma } from "../src/prisma.js";

describe("TASK-06: Manifest & Auto Sync Pull Flow", () => {
  const rawDeviceToken = "sinkro_dt_" + crypto.randomBytes(24).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawDeviceToken).digest("hex");

  let clientId: string;
  let playlistId: string;
  let mediaId: string;
  let scheduleId: string;
  let firstManifestHash: string;

  beforeAll(async () => {
    // 1. Buat client APPROVED dengan token
    const client = await prisma.client.create({
      data: {
        deviceFingerprint: `manifest_test_fp_${Date.now()}`,
        deviceName: "TV Manifest Test",
        status: "APPROVED",
        tokenHash,
        lastSeenAt: new Date(),
      },
    });
    clientId = client.id;

    // 2. Buat media
    const media = await prisma.media.create({
      data: {
        title: "Media Siaran Uji",
        type: "TEXT",
        filename: "siaran.txt",
        mimeType: "text/plain",
        sizeBytes: 15,
        sha256: `sha_manifest_${Date.now()}`,
        storagePath: "/dummy/siaran.txt",
        textContent: "Siaran Langsung",
        createdBy: "user_test",
      },
    });
    mediaId = media.id;

    // 3. Buat playlist
    const playlist = await prisma.playlist.create({
      data: {
        name: "Playlist Siaran Uji",
        version: 1,
        items: {
          create: {
            mediaId: media.id,
            position: 1,
            durationSec: 20,
          },
        },
      },
    });
    playlistId = playlist.id;

    // 4. Buat schedule aktif
    const schedule = await prisma.schedule.create({
      data: {
        name: "Jadwal Siaran Uji",
        playlistId: playlist.id,
        startAt: new Date(Date.now() - 60000), // 1 menit lalu
        endAt: new Date(Date.now() + 3600000), // 1 jam ke depan
        priority: 10,
        isActive: true,
      },
    });
    scheduleId = schedule.id;
  });

  afterAll(async () => {
    if (scheduleId) await prisma.schedule.delete({ where: { id: scheduleId } }).catch(() => {});
    if (playlistId) await prisma.playlist.delete({ where: { id: playlistId } }).catch(() => {});
    if (mediaId) await prisma.media.delete({ where: { id: mediaId } }).catch(() => {});
    if (clientId) await prisma.client.delete({ where: { id: clientId } }).catch(() => {});
    await prisma.$disconnect();
  });

  it("GET /api/v1/client/manifest tanpa header X-Client-Token -> 401 UNAUTHORIZED", async () => {
    const res = await request(app).get("/api/v1/client/manifest");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("GET /api/v1/client/manifest dengan token valid -> 200 OK dengan daftar item tayang", async () => {
    const res = await request(app)
      .get("/api/v1/client/manifest")
      .set("X-Client-Token", rawDeviceToken);

    expect(res.status).toBe(200);
    expect(res.body.data.unchanged).toBe(false);
    expect(res.body.data.manifest_version).toBeDefined();
    expect(res.body.data.poll_interval_seconds).toBe(60);
    expect(res.body.data.items.length).toBe(1);
    expect(res.body.data.items[0].media_id).toBe(mediaId);

    firstManifestHash = res.body.data.manifest_version;

    // Periksa bahwa last_sync_at dan last_manifest_hash di DB terupdate
    const clientInDb = await prisma.client.findUnique({ where: { id: clientId } });
    expect(clientInDb?.lastManifestHash).toBe(firstManifestHash);
  });

  it("GET /api/v1/client/manifest dengan ?since=<hash_sama> -> 200 OK unchanged: true", async () => {
    const res = await request(app)
      .get(`/api/v1/client/manifest?since=${firstManifestHash}`)
      .set("X-Client-Token", rawDeviceToken);

    expect(res.status).toBe(200);
    expect(res.body.data.unchanged).toBe(true);
    expect(res.body.data.manifest_version).toBe(firstManifestHash);
    // Tidak mengirimkan daftar item ulang untuk menghemat bandwidth (DEC-016)
    expect(res.body.data.items).toBeUndefined();
  });

  it("GET /api/v1/client/manifest mendeteksi perubahan versi playlist", async () => {
    // Naikkan versi playlist
    await prisma.playlist.update({
      where: { id: playlistId },
      data: { version: { increment: 1 } },
    });

    const res = await request(app)
      .get(`/api/v1/client/manifest?since=${firstManifestHash}`)
      .set("X-Client-Token", rawDeviceToken);

    expect(res.status).toBe(200);
    expect(res.body.data.unchanged).toBe(false); // Berubah!
    expect(res.body.data.manifest_version).not.toBe(firstManifestHash);
    expect(res.body.data.items.length).toBe(1);
  });

  it("POST /api/v1/client/sync-failure -> 200 OK dan tercatat di audit log", async () => {
    const res = await request(app)
      .post("/api/v1/client/sync-failure")
      .set("X-Client-Token", rawDeviceToken)
      .send({
        error_message: "Network timeout saat mengunduh berkas video",
        media_id: mediaId,
      });

    expect(res.status).toBe(200);

    const log = await prisma.auditLog.findFirst({
      where: {
        action: "SYNC_FAILED",
        actorId: clientId,
      },
    });
    expect(log).toBeDefined();
    expect(log?.actorType).toBe("CLIENT");
  });

  it("GET /api/v1/client/manifest setelah client di-revoke -> 401 UNAUTHORIZED", async () => {
    // Revoke client
    await prisma.client.update({
      where: { id: clientId },
      data: { status: "REVOKED", tokenHash: null },
    });

    const res = await request(app)
      .get("/api/v1/client/manifest")
      .set("X-Client-Token", rawDeviceToken);

    expect(res.status).toBe(401);
  });
});
