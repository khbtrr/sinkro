import "./env.js";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { clerkMiddleware } from "@clerk/express";
import { errorHandler } from "./middlewares/errorHandler.js";
import { clientRegisterRouter } from "./routes/client/register.js";
import { clientMediaRouter } from "./routes/client/media.js";
import { clientManifestRouter } from "./routes/client/manifest.js";
import { clientManifestV2Router } from "./routes/client/manifestV2.js";
import { adminClientsRouter } from "./routes/admin/clients.js";
import { adminGroupsRouter } from "./routes/admin/groups.js";
import { adminMediaRouter } from "./routes/admin/media.js";
import { adminPlaylistsRouter } from "./routes/admin/playlists.js";
import { adminSchedulesRouter } from "./routes/admin/schedules.js";
import { adminSystemRouter } from "./routes/admin/system.js";
import { adminAuditRouter } from "./routes/admin/audit.js";

export const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    origin: true,
    credentials: true,
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Client-Token",
      "X-Client-Id",
      "X-Pairing-Code",
      "X-Player-Version",
      "x-test-role",
      "x-test-user-id",
    ],
  })
);
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

if (process.env.NODE_ENV !== "test") {
  app.use(morgan("dev"));
}

// Clerk auth middleware untuk memeriksa sesi JWT pada request
// Di lingkungan testing, clerkMiddleware dilewati jika kunci testing dummy
if (process.env.NODE_ENV !== "test") {
  app.use(clerkMiddleware());
} else if (process.env.CLERK_PUBLISHABLE_KEY && process.env.CLERK_PUBLISHABLE_KEY.endsWith("$")) {
  try {
    app.use(clerkMiddleware());
  } catch (err) {
    console.warn("Clerk middleware dilewati di testing:", err);
  }
}

// Health check endpoint
app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

// Routes
app.use("/api/v1/client", clientRegisterRouter);
app.use("/api/v1/client", clientManifestRouter);
app.use("/api/v1/client/media", clientMediaRouter);
app.use("/api/v2/client", clientManifestV2Router);
app.use("/api/v1/admin/clients", adminClientsRouter);
app.use("/api/v1/admin/groups", adminGroupsRouter);
app.use("/api/v1/admin/media", adminMediaRouter);
app.use("/api/v1/admin/playlists", adminPlaylistsRouter);
app.use("/api/v1/admin/schedules", adminSchedulesRouter);
app.use("/api/v1/admin/system", adminSystemRouter);
app.use("/api/v1/admin/audit", adminAuditRouter);

// Global Error Handler
app.use(errorHandler);
