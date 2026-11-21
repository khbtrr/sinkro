import fs from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import yauzl from "yauzl";
import { fileTypeFromFile } from "file-type";
import { ApiError } from "../middlewares/errorHandler.js";

const STORAGE_ROOT = path.resolve(process.env.MEDIA_STORAGE_PATH || "./media-storage");

export async function ensureStorageRoot(): Promise<string> {
  await fs.mkdir(STORAGE_ROOT, { recursive: true });
  return STORAGE_ROOT;
}

export function getMediaDir(mediaId: string): string {
  return path.join(STORAGE_ROOT, mediaId);
}

/**
 * Menghitung hash SHA-256 dari berkas di disk
 */
export async function calculateFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = createReadStream(filePath);
    let isSettled = false;

    const finish = () => {
      if (!isSettled) {
        isSettled = true;
        resolve(hash.digest("hex"));
      }
    };

    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", (err) => {
      if (!isSettled) {
        isSettled = true;
        stream.destroy();
        reject(err);
      }
    });
    stream.on("close", finish);
    stream.on("end", () => {
      stream.destroy();
      setTimeout(finish, 20);
    });
  });
}

/**
 * Memindahkan berkas secara aman dengan proteksi lock file di Windows (EBUSY/EPERM/EXDEV)
 */
export async function safeMoveFile(source: string, destination: string, maxRetries = 5): Promise<void> {
  // Percobaan 1-5 dengan fs.rename (atomic, cepat)
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await fs.rename(source, destination);
      return;
    } catch (err: any) {
      if (err.code === "EXDEV" || err.code === "EBUSY" || err.code === "EPERM") {
        await new Promise((r) => setTimeout(r, attempt * 100));
      } else {
        throw err;
      }
    }
  }

  // Jika fs.rename gagal (misal lock Windows atau beda partisi drive), fallback ke copy + unlink dengan retry
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await fs.copyFile(source, destination);
      await fs.unlink(source).catch(() => {});
      return;
    } catch (err: any) {
      if (attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt * 150));
    }
  }
}

/**
 * Membaca durasi video MP4 (dalam detik) dari atom mvhd container ISO-BMFF
 */
export async function getMp4Duration(filePath: string): Promise<number | null> {
  return new Promise((resolve) => {
    // Baca hingga 2MB (moov atom biasanya terletak di awal atau sebelum mdat)
    const stream = createReadStream(filePath, { start: 0, end: 2097152 });
    const chunks: Buffer[] = [];
    stream.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    stream.on("error", () => {
      stream.destroy();
      resolve(null);
    });
    stream.on("close", () => {
      const buffer = Buffer.concat(chunks);
      const mvhdIndex = buffer.indexOf("mvhd");
      if (mvhdIndex === -1) {
        return resolve(null);
      }

      try {
        const version = buffer.readUInt8(mvhdIndex + 4);
        let timeScale: number;
        let duration: number;

        if (version === 0) {
          timeScale = buffer.readUInt32BE(mvhdIndex + 4 + 4 + 4 + 4);
          duration = buffer.readUInt32BE(mvhdIndex + 4 + 4 + 4 + 4 + 4);
        } else if (version === 1) {
          timeScale = buffer.readUInt32BE(mvhdIndex + 4 + 4 + 8 + 8);
          const durationBig = buffer.readBigUInt64BE(mvhdIndex + 4 + 4 + 8 + 8 + 4);
          duration = Number(durationBig);
        } else {
          return resolve(null);
        }

        if (timeScale > 0 && duration > 0) {
          const durationSec = Math.round(duration / timeScale);
          return resolve(durationSec);
        }
      } catch {
        // Abaikan galat parsing
      }
      resolve(null);
    });
  });
}

/**
 * Validasi magic bytes berkas menggunakan file-type
 */
export async function validateMediaFileType(
  filePath: string,
  declaredType: "VIDEO" | "IMAGE" | "HTML"
): Promise<{ mimeType: string }> {
  const result = await fileTypeFromFile(filePath);

  if (declaredType === "VIDEO") {
    const validVideoMimes = ["video/mp4", "video/quicktime", "video/webm", "video/x-m4v"];
    if (!result || !validVideoMimes.includes(result.mime)) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        `Berkas video harus berformat MP4 yang valid (terdeteksi: ${result ? result.mime : "tidak dikenal"}).`
      );
    }
    return { mimeType: result.mime === "video/quicktime" || result.mime === "video/x-m4v" ? "video/mp4" : result.mime };
  }

  if (declaredType === "IMAGE") {
    if (!result || !["image/jpeg", "image/png"].includes(result.mime)) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        `Berkas gambar harus berupa JPEG atau PNG yang valid (terdeteksi: ${result ? result.mime : "tidak dikenal"}).`
      );
    }
    return { mimeType: result.mime };
  }

  if (declaredType === "HTML") {
    if (!result || result.mime !== "application/zip") {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        `Bundel HTML harus berupa arsip ZIP yang valid (terdeteksi: ${result ? result.mime : "tidak dikenal"}).`
      );
    }
    return { mimeType: result.mime };
  }

  throw new ApiError(400, "VALIDATION_ERROR", "Tipe media tidak didukung");
}

/**
 * Validasi dan ekstrak bundel ZIP HTML dengan proteksi anti zip-slip (DEC-013)
 */
export async function validateAndExtractHtmlZip(
  zipPath: string,
  targetExtractDir: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (err, zipfile) => {
      if (err || !zipfile) {
        return reject(new ApiError(400, "VALIDATION_ERROR", "Gagal membaca arsip ZIP"));
      }

      let hasRootIndexHtml = false;
      const extractedFiles: string[] = [];

      zipfile.readEntry();

      zipfile.on("entry", async (entry: yauzl.Entry) => {
        const entryPath = entry.fileName;

        // Anti Zip-Slip: tolak path traversal atau leading slash
        if (
          entryPath.includes("..") ||
          path.isAbsolute(entryPath) ||
          entryPath.startsWith("/") ||
          entryPath.startsWith("\\")
        ) {
          zipfile.close();
          return reject(
            new ApiError(400, "VALIDATION_ERROR", "Arsip ZIP mengandung jalur direktori tidak aman (zip-slip)")
          );
        }

        // Cek apakah ada index.html di root
        if (entryPath.toLowerCase() === "index.html") {
          hasRootIndexHtml = true;
        }

        const destPath = path.join(targetExtractDir, entryPath);

        // Jika direktori
        if (entryPath.endsWith("/")) {
          try {
            await fs.mkdir(destPath, { recursive: true });
            zipfile.readEntry();
          } catch (mkdirErr) {
            zipfile.close();
            reject(mkdirErr);
          }
          return;
        }

        // Jika file
        try {
          await fs.mkdir(path.dirname(destPath), { recursive: true });
        } catch (mkdirErr) {
          zipfile.close();
          return reject(mkdirErr);
        }

        zipfile.openReadStream(entry, (streamErr, readStream) => {
          if (streamErr || !readStream) {
            zipfile.close();
            return reject(streamErr || new Error("Gagal membaca entri berkas ZIP"));
          }

          const writeStream = createWriteStream(destPath);
          readStream.pipe(writeStream);

          writeStream.on("finish", () => {
            extractedFiles.push(destPath);
            zipfile.readEntry();
          });

          writeStream.on("error", (wErr) => {
            zipfile.close();
            reject(wErr);
          });
        });
      });

      zipfile.on("end", () => {
        if (!hasRootIndexHtml) {
          return reject(
            new ApiError(400, "VALIDATION_ERROR", "Bundel ZIP wajib memiliki berkas index.html pada root direktori")
          );
        }
        resolve();
      });

      zipfile.on("error", (zErr) => {
        reject(
          new ApiError(
            400,
            "VALIDATION_ERROR",
            `Arsip ZIP tidak valid atau berpotensi bahaya (zip-slip): ${zErr.message}`
          )
        );
      });
    });
  });
}

/**
 * Mendapatkan informasi penggunaan kapasitas ruang disk
 */
export async function getDiskUsageInfo(): Promise<{
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  free_percentage: number;
  is_low_space: boolean;
}> {
  const root = await ensureStorageRoot();
  const stats = await fs.statfs(root);

  const totalBytes = stats.blocks * stats.bsize;
  const freeBytes = stats.bavail * stats.bsize;
  const usedBytes = Math.max(0, totalBytes - freeBytes);
  const freePercentage = totalBytes > 0 ? (freeBytes / totalBytes) * 100 : 0;
  const isLowSpace = freePercentage < 10.0; // DEC-018

  return {
    total_bytes: totalBytes,
    used_bytes: usedBytes,
    free_bytes: freeBytes,
    free_percentage: Math.round(freePercentage * 10) / 10,
    is_low_space: isLowSpace,
  };
}
