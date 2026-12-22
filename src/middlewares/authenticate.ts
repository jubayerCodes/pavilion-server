import type { NextFunction, Request, Response } from "express";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { ACCESS_COOKIE_NAME, verifyToken } from "../utils/jwt";

/**
 * Strictly cookie-based JWT authentication (no Bearer header fallback — decision U28).
 * Loads fresh role and isBlocked status from PostgreSQL on every request.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[ACCESS_COOKIE_NAME] as string | undefined;

    if (!token) {
      return next(new AppError(401, "Authentication required. Please log in."));
    }

    let payload: { sub: string };
    try {
      payload = verifyToken("access", token);
    } catch {
      return next(new AppError(401, "Your session has expired. Please log in again."));
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        role: true,
        isBlocked: true,
        createdAt: true,
      },
    });

    if (!user) {
      return next(new AppError(401, "User account no longer exists."));
    }

    if (user.isBlocked) {
      return next(new AppError(403, "Your account has been blocked. Contact support."));
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}
