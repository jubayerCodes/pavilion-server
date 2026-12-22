import type { NextFunction, Request, RequestHandler, Response } from "express";

/** Wraps async Express route handlers so thrown errors flow to errorHandler. */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
