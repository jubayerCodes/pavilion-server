import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/apiResponse";
import { statsService } from "./stats.service";

const getPlayerStats = async (req: Request, res: Response) => {
  const data = await statsService.getPlayerStats(req.user!.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: "Player stats fetched",
    data,
  });
};

const getOwnerStats = async (req: Request, res: Response) => {
  const data = await statsService.getOwnerStats(req.user!.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: "Owner stats fetched",
    data,
  });
};

const getAdminStats = async (_req: Request, res: Response) => {
  const data = await statsService.getAdminStats();
  return sendSuccess(res, {
    statusCode: 200,
    message: "Admin stats fetched",
    data,
  });
};

export const statsController = {
  getPlayerStats,
  getOwnerStats,
  getAdminStats,
};
