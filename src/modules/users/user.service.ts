import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/AppError";
import type { ListUsersQuery, UpdateUserBlockInput, UpdateUserRoleInput } from "./user.validation";

const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  role: true,
  isBlocked: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

/** Lists platform users with optional search (name/email), role, and active/blocked filter. */
const listUsers = async (query: ListUsersQuery) => {
  const where: Prisma.UserWhereInput = {};

  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: "insensitive" } },
      { email: { contains: query.search, mode: "insensitive" } },
    ];
  }
  if (query.role) {
    where.role = query.role;
  }
  if (query.status === "active") {
    where.isBlocked = false;
  } else if (query.status === "blocked") {
    where.isBlocked = true;
  }

  return prisma.user.findMany({
    where,
    select: SAFE_USER_SELECT,
    orderBy: { createdAt: "desc" },
  });
};

/** Changes a user's role. Prevents an admin from modifying their own role. */
const updateUserRole = async (targetUserId: string, adminId: string, input: UpdateUserRoleInput) => {
  if (targetUserId === adminId) {
    throw new AppError(400, "You cannot change your own role.");
  }

  const existing = await prisma.user.findUnique({ where: { id: targetUserId }, select: { id: true } });
  if (!existing) {
    throw new AppError(404, "User not found.");
  }

  return prisma.user.update({
    where: { id: targetUserId },
    data: { role: input.role },
    select: SAFE_USER_SELECT,
  });
};

/** Blocks or unblocks a user. Prevents an admin from blocking themselves. */
const updateUserBlock = async (targetUserId: string, adminId: string, input: UpdateUserBlockInput) => {
  if (targetUserId === adminId) {
    throw new AppError(400, "You cannot block your own account.");
  }

  const existing = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, isBlocked: true },
  });
  if (!existing) {
    throw new AppError(404, "User not found.");
  }

  const nextBlocked = typeof input.isBlocked === "boolean" ? input.isBlocked : !existing.isBlocked;

  return prisma.user.update({
    where: { id: targetUserId },
    data: { isBlocked: nextBlocked },
    select: SAFE_USER_SELECT,
  });
};

export const userService = {
  listUsers,
  updateUserRole,
  updateUserBlock,
};
