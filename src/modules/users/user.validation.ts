import { Role } from "@prisma/client";
import { z } from "zod";

export const listUsersQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  role: z.nativeEnum(Role).optional(),
  status: z.enum(["active", "blocked"]).optional(),
});

export const userIdParamSchema = z.object({
  id: z.string().min(1, "User ID is required"),
});

export const updateUserRoleBodySchema = z.object({
  role: z.nativeEnum(Role),
});

export const updateUserBlockBodySchema = z.object({
  isBlocked: z.boolean().optional(),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleBodySchema>;
export type UpdateUserBlockInput = z.infer<typeof updateUserBlockBodySchema>;
