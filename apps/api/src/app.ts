import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { clerkMiddleware } from "@clerk/express";
import { errorHandler } from "./middlewares/errorHandler.js";
import { clientRegisterRouter } from "./routes/client/register.js";
import { adminClientsRouter } from "./routes/admin/clients.js";

export const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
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
app.use("/api/v1/admin/clients", adminClientsRouter);

// Global Error Handler
app.use(errorHandler);
