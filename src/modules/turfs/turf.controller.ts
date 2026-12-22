import type { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/apiResponse";
import { turfService } from "./turf.service";
import type { ListTurfsQuery } from "./turf.validation";

const listPublic = asyncHandler(async (req: Request, res: Response) => {
  const result = await turfService.listPublicTurfs(req.query as unknown as ListTurfsQuery);
  return sendSuccess(res, result.data, 200, result.meta);
});

const listAllAdmin = asyncHandler(async (req: Request, res: Response) => {
  const result = await turfService.listAllTurfsForAdmin(req.query as unknown as ListTurfsQuery);
  return sendSuccess(res, result.data, 200, result.meta);
});

const listMine = asyncHandler(async (req: Request, res: Response) => {
  const turfs = await turfService.listMyTurfs(req.user!.id);
  return sendSuccess(res, turfs);
});

const getById = asyncHandler(async (req: Request, res: Response) => {
  const turf = await turfService.getTurfById(String(req.params.id));
  return sendSuccess(res, turf);
});

const getSlots = asyncHandler(async (req: Request, res: Response) => {
  const date = typeof req.query.date === "string" ? req.query.date : undefined;
  const result = await turfService.getTurfSlots(String(req.params.id), date);
  return sendSuccess(res, result);
});

const create = asyncHandler(async (req: Request, res: Response) => {
  const turf = await turfService.createTurf(req.user!.id, req.body);
  return sendSuccess(res, turf, 201);
});

const update = asyncHandler(async (req: Request, res: Response) => {
  const turf = await turfService.updateTurf(String(req.params.id), req.user!, req.body);
  return sendSuccess(res, turf);
});

const remove = asyncHandler(async (req: Request, res: Response) => {
  const result = await turfService.deleteTurf(String(req.params.id), req.user!);
  return sendSuccess(res, result);
});

export const turfController = {
  listPublic,
  listAllAdmin,
  listMine,
  getById,
  getSlots,
  create,
  update,
  remove,
};
