import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/apiResponse";
import { userService } from "./user.service";
import type { ListUsersQuery, UpdateUserBlockInput, UpdateUserRoleInput } from "./user.validation";

const listUsers = async (req: Request, res: Response) => {
  const users = await userService.listUsers(req.query as unknown as ListUsersQuery);
  return sendSuccess(res, {
    statusCode: 200,
    message: "Users fetched",
    data: users,
  });
};

const updateUserRole = async (req: Request, res: Response) => {
  const updated = await userService.updateUserRole(
    String(req.params.id),
    req.user!.id,
    req.body as UpdateUserRoleInput,
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: `User role updated to ${updated.role}`,
    data: updated,
  });
};

const updateUserBlock = async (req: Request, res: Response) => {
  const updated = await userService.updateUserBlock(
    String(req.params.id),
    req.user!.id,
    req.body as UpdateUserBlockInput,
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: updated.isBlocked ? "User blocked" : "User unblocked",
    data: updated,
  });
};

export const userController = {
  listUsers,
  updateUserRole,
  updateUserBlock,
};
