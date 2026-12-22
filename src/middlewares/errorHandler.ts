import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";

function isOverlapConflict(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2010" || String(err.meta?.code) === "23P01") return true;
  }
  return (
    err instanceof Error &&
    (err.message.includes("no_overlapping_active_bookings") || err.message.includes("23P01"))
  );
}

/** Central Express error handler returning { success: false, message, errors? }. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      ...(err.errors ? { errors: err.errors } : {}),
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: err.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    });
  }

  if (isOverlapConflict(err)) {
    return res.status(409).json({
      success: false,
      message: "That time was just taken. Please pick another.",
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "A record with this unique value already exists.",
      });
    }
    if (err.code === "P2025") {
      return res.status(404).json({
        success: false,
        message: "Requested record was not found.",
      });
    }
  }

  console.error("Unhandled error:", err);
  return res.status(500).json({
    success: false,
    message:
      env.NODE_ENV === "development" && err instanceof Error
        ? err.message
        : "Something went wrong. Please try again.",
  });
}
