import { Router } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs/promises";
import crypto from "node:crypto";
import { prisma } from "../../prisma.js";
import { requireRole } from "../../middlewares/auth.js";
import { ApiError } from "../../middlewares/errorHandler.js";
import {
  AdminCreateTextMediaSchema,
  MediaTypeEnum,
  SYSTEM_LIMITS,
} from "@sinkro/shared";
import {
  ensureStorageRoot,
  getMediaDir,
  calculateFileSha256,
  validateMediaFileType,
  validateAndExtractHtmlZip,
  safeMoveFile,
  getMp4Duration,
} from "../../services/storage.js";

export const adminMediaRouter = Router();

// Konfigurasi Multer untuk temporary upload
const tempUploadDir = path.resolve("./media-storage/temp");

const upload = multer({
  dest: tempUploadDir,
  limits: {
    fileSize: SYSTEM_LIMITS.MAX_VIDEO_BYTES, // 500 MB max global
  },
});

// Pastikan direktori temp ada saat startup
ensureStorageRoot().then(() => fs.mkdir(tempUploadDir, { recursive: true }));

/**
 * POST /api/v1/admin/media
 * Unggah berkas media biner (VIDEO, IMAGE, HTML).
 */
adminMediaRouter.post(
  "/",
  requireRole(["ADMIN", "OPERATOR"]),
  (req, res, next) => {
    upload.single("file")(req, res, (err) => {
      if (err) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return next(
            new ApiError(413, "PAYLOAD_TOO_LARGE", "Ukuran berkas melebihi batas maksimal 500 MB")
          );
        }
        return next(new ApiError(400, "VALIDATION_ERROR", err.message));
      }
      next();
    });
  },
  async (req, res, next) => {
    const file = req.file;
    let tempFilePath: string | null = file ? file.path : null;

    try {
      if (!file) {
        throw new ApiError(400, "VALIDATION_ERROR", "Berkas media wajib diunggah");
      }

      const rawType = req.body.type as string | undefined;
      const title = (req.body.title as string | undefined)?.trim();

      if (!title) {
        throw new ApiError(400, "VALIDATION_ERROR", "Judul media wajib diisi");
      }

      if (!rawType || !["VIDEO", "IMAGE", "HTML"].includes(rawType)) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          "Tipe media harus berupa VIDEO, IMAGE, atau HTML"
        );
      }

      const mediaType = rawType as "VIDEO" | "IMAGE" | "HTML";

      // Validasi batas ukuran per tipe spesifik (DEC-012)
      if (mediaType === "IMAGE" && file.size > SYSTEM_LIMITS.MAX_IMAGE_BYTES) {
        throw new ApiError(
          413,
          "PAYLOAD_TOO_LARGE",
          "Ukuran berkas gambar melebihi batas maksimal 20 MB"
        );
      }

      if (mediaType === "HTML" && file.size > SYSTEM_LIMITS.MAX_HTML_ZIP_BYTES) {
        throw new ApiError(
          413,
          "PAYLOAD_TOO_LARGE",
          "Ukuran bundel ZIP HTML melebihi batas maksimal 50 MB"
        );
      }

      // Validasi magic bytes (file-type)
      const { mimeType } = await validateMediaFileType(file.path, mediaType);

      // Hitung SHA-256
      const sha256 = await calculateFileSha256(file.path);

      // Cek deduplikasi (DEC-012)
      const existingMedia = await prisma.media.findUnique({
        where: { sha256 },
      });

      if (existingMedia) {
        throw new ApiError(
          409,
          "CONFLICT",
          `Berkas media identik sudah ada dengan judul "${existingMedia.title}".`,
          {
            existing_id: existingMedia.id,
            existing_title: existingMedia.title,
          }
        );
      }

      // Siapkan direktori permanen media
      const mediaId = crypto.randomUUID();
      const targetDir = getMediaDir(mediaId);
      await fs.mkdir(targetDir, { recursive: true });

      const finalStoragePath = path.join(targetDir, file.originalname);
      let bundlePath: string | null = null;

      if (mediaType === "HTML") {
        const bundleDir = path.join(targetDir, "bundle");
        await fs.mkdir(bundleDir, { recursive: true });
        // Ekstrak ZIP dengan validasi index.html & anti zip-slip
        await validateAndExtractHtmlZip(file.path, bundleDir);
        bundlePath = bundleDir;
        // Pindahkan berkas zip asli
        await safeMoveFile(file.path, finalStoragePath);
      } else {
        await safeMoveFile(file.path, finalStoragePath);
      }

      tempFilePath = null; // Sudah berhasil dipindahkan

      let durationSec: number | null = null;
      if (mediaType === "VIDEO") {
        const clientSec = Number(req.body.duration_sec);
        if (clientSec && clientSec > 0) {
          durationSec = Math.round(clientSec);
        } else {
          durationSec = await getMp4Duration(finalStoragePath);
        }
      }

      const created = await prisma.media.create({
        data: {
          id: mediaId,
          title,
          type: mediaType,
          filename: file.originalname,
          mimeType,
          sizeBytes: file.size,
          durationSec,
          sha256,
          storagePath: finalStoragePath,
          bundlePath,
          createdBy: req.user!.userId,
        },
      });

      // Audit log
      await prisma.auditLog.create({
        data: {
          actorType: "USER",
          actorId: req.user!.userId,
          action: "MEDIA_UPLOAD",
          targetType: "MEDIA",
          targetId: created.id,
          detail: {
            title: created.title,
            type: created.type,
            size_bytes: created.sizeBytes,
            sha256: created.sha256,
          },
        },
      });

      res.status(201).json({
        data: {
          id: created.id,
          title: created.title,
          type: created.type,
          filename: created.filename,
          mime_type: created.mimeType,
          size_bytes: created.sizeBytes,
          duration_sec: (created as any).durationSec || durationSec || null,
          sha256: created.sha256,
          storage_path: created.storagePath,
          created_at: created.createdAt.toISOString(),
        },
      });
    } catch (err) {
      if (tempFilePath) {
        fs.unlink(tempFilePath).catch(() => {});
      }
      next(err);
    }
  }
);

/**
 * POST /api/v1/admin/media/text
 * Membuat media teks judul + isi (DEC-002, DEC-013).
 */
adminMediaRouter.post("/text", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const input = AdminCreateTextMediaSchema.parse(req.body);

    const encoder = new TextEncoder();
    const bytes = encoder.encode(input.content);
    const sizeBytes = bytes.length;

    // Hitung SHA-256 dari teks
    const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");

    // Cek deduplikasi (DEC-012)
    const existing = await prisma.media.findUnique({
      where: { sha256 },
    });

    if (existing) {
      throw new ApiError(
        409,
        "CONFLICT",
        `Konten teks identik sudah ada dengan judul "${existing.title}".`,
        {
          existing_id: existing.id,
          existing_title: existing.title,
        }
      );
    }

    const mediaId = crypto.randomUUID();
    const targetDir = getMediaDir(mediaId);
    await fs.mkdir(targetDir, { recursive: true });

    const filePath = path.join(targetDir, "content.txt");
    await fs.writeFile(filePath, input.content, "utf8");

    const created = await prisma.media.create({
      data: {
        id: mediaId,
        title: input.title,
        type: "TEXT",
        filename: "content.txt",
        mimeType: "text/plain",
        sizeBytes,
        sha256,
        storagePath: filePath,
        textContent: input.content,
        createdBy: req.user!.userId,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "MEDIA_CREATE_TEXT",
        targetType: "MEDIA",
        targetId: created.id,
        detail: {
          title: created.title,
          sha256: created.sha256,
        },
      },
    });

    res.status(201).json({
      data: {
        id: created.id,
        title: created.title,
        type: created.type,
        size_bytes: created.sizeBytes,
        sha256: created.sha256,
        text_content: created.textContent,
        created_at: created.createdAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/admin/media
 * Menampilkan daftar seluruh media dengan filter dan paginasi.
 */
adminMediaRouter.get("/", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const rawType = req.query.type as string | undefined;
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    const cursor = req.query.cursor as string | undefined;

    const whereClause: any = {};
    if (rawType && Object.values(MediaTypeEnum).includes(rawType as any)) {
      whereClause.type = rawType;
    }

    const mediaList = await prisma.media.findMany({
      where: whereClause,
      take: limit + 1,
      skip: cursor ? 1 : 0,
      cursor: cursor ? { id: cursor } : undefined,
      orderBy: { createdAt: "desc" },
    });

    let nextCursor: string | null = null;
    let items = mediaList;

    if (mediaList.length > limit) {
      const nextItem = items.pop();
      nextCursor = nextItem ? nextItem.id : null;
    }

    res.status(200).json({
      data: items.map((m) => ({
        id: m.id,
        title: m.title,
        type: m.type,
        filename: m.filename,
        mime_type: m.mimeType,
        size_bytes: m.sizeBytes,
        duration_sec: (m as any).durationSec || (m as any).duration_sec || null,
        sha256: m.sha256,
        text_content: m.textContent,
        download_url: `/api/v1/client/media/${m.id}/content`,
        created_at: m.createdAt.toISOString(),
        created_by: m.createdBy,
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

/**
 * DELETE /api/v1/admin/media/:id
 * Menghapus media jika tidak digunakan dalam playlist mana pun (DEC-017).
 */
adminMediaRouter.delete("/:id", requireRole(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const mediaId = String(req.params.id);

    const media = await prisma.media.findUnique({
      where: { id: mediaId },
      include: {
        items: {
          include: {
            playlist: true,
          },
        },
      },
    });

    if (!media) {
      throw new ApiError(404, "NOT_FOUND", "Media tidak ditemukan");
    }

    // Tolak jika sedang digunakan dalam playlist mana pun (DEC-017)
    if (media.items.length > 0) {
      const playlistNames = Array.from(new Set(media.items.map((item) => item.playlist.name)));
      throw new ApiError(
        409,
        "CONFLICT",
        `Media "${media.title}" tidak dapat dihapus karena masih digunakan di ${playlistNames.length} playlist.`,
        {
          playlists: playlistNames,
        }
      );
    }

    // Hapus record di database
    await prisma.media.delete({
      where: { id: mediaId },
    });

    // Hapus direktori media dari filesystem
    const targetDir = getMediaDir(mediaId);
    fs.rm(targetDir, { recursive: true, force: true }).catch((err) => {
      console.warn("Gagal menghapus berkas di storage:", err);
    });

    // Audit log
    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: req.user!.userId,
        action: "MEDIA_DELETE",
        targetType: "MEDIA",
        targetId: mediaId,
        detail: {
          title: media.title,
          filename: media.filename,
          sha256: media.sha256,
        },
      },
    });

    res.status(200).json({
      data: {
        id: mediaId,
        deleted: true,
      },
    });
  } catch (err) {
    next(err);
  }
});
