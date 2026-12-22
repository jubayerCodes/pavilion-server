import type { CookieOptions, Response } from "express";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../config/env";

export type TokenKind = "access" | "refresh";

export const ACCESS_COOKIE_NAME = "pavilion_access";
export const REFRESH_COOKIE_NAME = "pavilion_refresh";

const UNIT_MS: Record<string, number> = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

/** Converts an env duration string (e.g. "15m", "2h", "30d") into milliseconds. */
export function parseDurationToMs(duration: string): number {
  const match = duration.trim().match(/^(\d+)([smhd])$/i);
  if (!match) {
    throw new Error(`Invalid duration format "${duration}". Expected e.g. 15m, 1h, 30d.`);
  }
  return Number(match[1]) * UNIT_MS[match[2].toLowerCase()];
}

const TOKEN_CONFIG: Record<
  TokenKind,
  {
    secret: string;
    expiresIn: SignOptions["expiresIn"];
    cookieName: string;
    path: string;
    maxAgeMs: number;
  }
> = {
  access: {
    secret: env.JWT_SECRET,
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"],
    cookieName: ACCESS_COOKIE_NAME,
    path: "/",
    maxAgeMs: parseDurationToMs(env.JWT_ACCESS_EXPIRES_IN),
  },
  refresh: {
    secret: env.JWT_REFRESH_SECRET || `${env.JWT_SECRET}:refresh`,
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions["expiresIn"],
    cookieName: REFRESH_COOKIE_NAME,
    path: "/api/auth",
    maxAgeMs: parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN),
  },
};

export interface AuthTokenPayload {
  sub: string;
  type: TokenKind;
}

/** Signs an access or refresh JWT from the single TOKEN_CONFIG table. */
export function signToken(kind: TokenKind, userId: string): string {
  const { secret, expiresIn } = TOKEN_CONFIG[kind];
  return jwt.sign({ sub: userId, type: kind }, secret, { expiresIn });
}

/** Verifies an access or refresh JWT and enforces its expected type. */
export function verifyToken(kind: TokenKind, token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, TOKEN_CONFIG[kind].secret) as jwt.JwtPayload;
  if (!decoded || typeof decoded.sub !== "string" || decoded.type !== kind) {
    throw new Error(`Invalid ${kind} token`);
  }
  return { sub: decoded.sub, type: kind };
}

function baseCookieOptions(kind: TokenKind): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: TOKEN_CONFIG[kind].path,
  };
}

export function setTokenCookie(res: Response, kind: TokenKind, token: string): void {
  const cfg = TOKEN_CONFIG[kind];
  res.cookie(cfg.cookieName, token, { ...baseCookieOptions(kind), maxAge: cfg.maxAgeMs });
}

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  setTokenCookie(res, "access", accessToken);
  setTokenCookie(res, "refresh", refreshToken);
}

export function clearAuthCookies(res: Response): void {
  (["access", "refresh"] as TokenKind[]).forEach((kind) => {
    res.clearCookie(TOKEN_CONFIG[kind].cookieName, baseCookieOptions(kind));
  });
}
