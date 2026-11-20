import { Router } from "express";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { prisma } from "../../prisma.js";
import { ApiError } from "../../middlewares/errorHandler.js";

export const clientMediaRouter = Router();

/**
 * GET /api/v1/client/media/:id/content
 * Streaming atau unduh konten media biner dengan dukungan Range request (DEC-008).
 */
clientMediaRouter.get("/:id/content", async (req, res, next) => {
  try {
    const mediaId = String(req.params.id);

    const media = await prisma.media.findUnique({
      where: { id: mediaId },
    });

    if (!media) {
      throw new ApiError(404, "NOT_FOUND", "Media tidak ditemukan");
    }

    if (media.type === "TEXT") {
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("ETag", `"${media.sha256}"`);
      res.status(200).send(media.textContent || "");
      return;
    }

    const filePath = media.storagePath;
    try {
      await fsp.access(filePath);
    } catch {
      throw new ApiError(404, "NOT_FOUND", "Berkas fisik media tidak ditemukan di server");
    }

    const stat = await fsp.stat(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    res.setHeader("Content-Type", media.mimeType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("ETag", `"${media.sha256}"`);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");

    if (range) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

      if (start >= fileSize || end >= fileSize) {
        res.status(416).setHeader("Content-Range", `bytes */${fileSize}`);
        res.end();
        return;
      }

      const chunksize = end - start + 1;
      const fileStream = fs.createReadStream(filePath, { start, end });

      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${fileSize}`);
      res.setHeader("Content-Length", chunksize);
      fileStream.pipe(res);
    } else {
      res.status(200);
      res.setHeader("Content-Length", fileSize);
      fs.createReadStream(filePath).pipe(res);
    }
  } catch (err) {
    next(err);
  }
});
