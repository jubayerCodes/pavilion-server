import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { AppError } from "../utils/AppError";

/** Role-checking middleware (RBAC). Blocks valid tokens from accessing routes outside their role. */
export function authorize(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, "Authentication required."));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, "You don't have permission to perform this action."));
    }
    next();
  };
}
