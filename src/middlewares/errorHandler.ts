import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { env } from "../config/env";
import { sendError } from "../utils/apiResponse";
import { AppError } from "../utils/AppError";

const isOverlapConflict = (err: unknown): boolean => {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2010" || String(err.meta?.code) === "23P01") return true;
  }
  return (
    err instanceof Error &&
    (err.message.includes("no_overlapping_active_bookings") || err.message.includes("23P01"))
  );
};

/** Central Express error handler returning { success: false, statusCode, message, errors? }. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return sendError(res, { statusCode: err.statusCode, message: err.message, errors: err.errors });
  }

  if (err instanceof ZodError) {
    return sendError(res, {
      statusCode: 400,
      message: "Validation failed",
      errors: err.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    });
  }

  if (isOverlapConflict(err)) {
    return sendError(res, {
      statusCode: 409,
      message: "That time was just taken. Please pick another.",
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return sendError(res, { statusCode: 409, message: "A record with this unique value already exists." });
    }
    if (err.code === "P2025") {
      return sendError(res, { statusCode: 404, message: "Requested record was not found." });
    }
  }

  console.error("Unhandled error:", err);
  return sendError(res, {
    statusCode: 500,
    message:
      env.NODE_ENV === "development" && err instanceof Error
        ? err.message
        : "Something went wrong. Please try again.",
  });
}
