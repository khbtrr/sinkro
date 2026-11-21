import type { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ApiError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }

  if (err instanceof ZodError || (err && typeof err === "object" && "name" in err && err.name === "ZodError")) {
    const zodErr = err as ZodError;
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Data yang dikirim tidak valid",
        details: typeof zodErr.flatten === "function" ? zodErr.flatten().fieldErrors : zodErr.message,
      },
    });
    return;
  }

  if (err instanceof SyntaxError && "status" in err && err.status === 400) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Format JSON pada request body tidak valid",
      },
    });
    return;
  }

  console.error("Unhandled Internal Server Error:", err);
  const errorMessage = err instanceof Error ? err.message : String(err);
  res.status(500).json({
    error: {
      code: "INTERNAL",
      message: process.env.NODE_ENV === "production"
        ? "Terjadi kesalahan internal pada server"
        : `Kesalahan server: ${errorMessage}`,
      details: process.env.NODE_ENV === "production" ? undefined : (err instanceof Error ? err.stack : undefined),
    },
  });
}
