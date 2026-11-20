import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/prisma.js";

describe("TASK-01 & TASK-05: Auth Clerk & Client Pairing Flow", () => {
  const testFingerprint = `test_fp_${Date.now()}`;
  let createdClientId: string;
  let validPairingCode: string;
  let receivedDeviceToken: string;

  beforeAll(async () => {
    // Bersihkan data testing sebelumnya jika ada
    await prisma.client.deleteMany({
      where: { deviceFingerprint: { startsWith: "test_fp_" } },
    });
  });

  afterAll(async () => {
    await prisma.client.deleteMany({
      where: { deviceFingerprint: { startsWith: "test_fp_" } },
    });
    await prisma.$disconnect();
  });

  it("GET /health -> 200 OK", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("GET /api/v1/admin/clients tanpa JWT -> 401 UNAUTHORIZED", async () => {
    const res = await request(app).get("/api/v1/admin/clients");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("POST /api/v1/admin/clients/pair dengan role salah (USER biasa) -> 403 FORBIDDEN", async () => {
    const res = await request(app)
      .post("/api/v1/admin/clients/pair")
      .set("x-test-role", "GUEST" as any)
      .send({ pairing_code: "123456" });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("POST /api/v1/client/register -> 201 Created dengan kode 6 digit", async () => {
    const res = await request(app)
      .post("/api/v1/client/register")
      .send({
        device_fingerprint: testFingerprint,
        device_name: "TV Meja Piket Test",
        app_version: "1.0.0",
      });

    expect(res.status).toBe(201);
    expect(res.body.data.client_id).toBeDefined();
    expect(res.body.data.pairing_code).toMatch(/^\d{6}$/);
    expect(res.body.data.status).toBe("PENDING");

    createdClientId = res.body.data.client_id;
    validPairingCode = res.body.data.pairing_code;
  });

  it("GET /api/v1/client/pairing-status saat status masih PENDING", async () => {
    const res = await request(app)
      .get("/api/v1/client/pairing-status")
      .set("X-Client-Id", createdClientId)
      .set("X-Pairing-Code", validPairingCode);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("PENDING");
    expect(res.body.data.device_token).toBeUndefined();
  });

  it("POST /api/v1/admin/clients/pair dengan kode salah -> 404 NOT_FOUND", async () => {
    const res = await request(app)
      .post("/api/v1/admin/clients/pair")
      .set("x-test-role", "ADMIN")
      .send({ pairing_code: "999999" });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("POST /api/v1/admin/clients/pair dengan role OPERATOR -> 403 FORBIDDEN (hanya ADMIN)", async () => {
    const res = await request(app)
      .post("/api/v1/admin/clients/pair")
      .set("x-test-role", "OPERATOR")
      .send({ pairing_code: validPairingCode });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("POST /api/v1/admin/clients/pair oleh ADMIN dengan kode valid -> 200 APPROVED", async () => {
    const res = await request(app)
      .post("/api/v1/admin/clients/pair")
      .set("x-test-role", "ADMIN")
      .send({
        pairing_code: validPairingCode,
        device_name: "TV Meja Piket Lt.1 Disetujui",
      });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("APPROVED");
    expect(res.body.data.client_id).toBe(createdClientId);
    // Respons admin TIDAK boleh membocorkan device_token (DEC-004, DEC-009)
    expect(res.body.data.device_token).toBeUndefined();
  });

  it("GET /api/v1/client/pairing-status setelah di-approve -> menerima device_token sekali", async () => {
    const res = await request(app)
      .get("/api/v1/client/pairing-status")
      .set("X-Client-Id", createdClientId);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("APPROVED");
    expect(res.body.data.device_token).toBeDefined();
    expect(res.body.data.device_token).toMatch(/^sinkro_dt_[a-f0-9]{48}$/);

    receivedDeviceToken = res.body.data.device_token;

    // Pemanggilan kedua tidak lagi mengembalikan device_token
    const secondPoll = await request(app)
      .get("/api/v1/client/pairing-status")
      .set("X-Client-Id", createdClientId);

    expect(secondPoll.status).toBe(200);
    expect(secondPoll.body.data.status).toBe("APPROVED");
    expect(secondPoll.body.data.device_token).toBeUndefined();
  });

  it("GET /api/v1/admin/clients oleh OPERATOR -> menampilkan daftar dan status ONLINE", async () => {
    const res = await request(app)
      .get("/api/v1/admin/clients")
      .set("x-test-role", "OPERATOR");

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);

    const client = res.body.data.find((c: any) => c.id === createdClientId);
    expect(client).toBeDefined();
    expect(client.connection_status).toBe("ONLINE");
    expect(client.status).toBe("APPROVED");
  });

  it("POST /api/v1/admin/clients/:id/revoke oleh ADMIN -> 200 REVOKED", async () => {
    const res = await request(app)
      .post(`/api/v1/admin/clients/${createdClientId}/revoke`)
      .set("x-test-role", "ADMIN");

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("REVOKED");

    // Periksa di DB token_hash sudah dibersihkan
    const inDb = await prisma.client.findUnique({
      where: { id: createdClientId },
    });
    expect(inDb?.status).toBe("REVOKED");
    expect(inDb?.tokenHash).toBeNull();
  });
});
