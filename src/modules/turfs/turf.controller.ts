import type { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/apiResponse";
import { turfService } from "./turf.service";
import type { ListTurfsQuery } from "./turf.validation";

const getMeta = asyncHandler(async (_req: Request, res: Response) => {
  const meta = await turfService.getTurfMeta();
  return sendSuccess(res, { statusCode: 200, message: "Turf metadata fetched successfully", data: meta });
});

const listPublic = asyncHandler(async (req: Request, res: Response) => {
  const result = await turfService.listPublicTurfs(req.query as unknown as ListTurfsQuery);
  return sendSuccess(res, { statusCode: 200, message: "Turfs fetched successfully", data: result.data, meta: result.meta });
});

const listAllAdmin = asyncHandler(async (req: Request, res: Response) => {
  const result = await turfService.listAllTurfsForAdmin(req.query as unknown as ListTurfsQuery);
  return sendSuccess(res, { statusCode: 200, message: "All turfs fetched successfully", data: result.data, meta: result.meta });
});

const listMine = asyncHandler(async (req: Request, res: Response) => {
  const turfs = await turfService.listMyTurfs(req.user!.id);
  return sendSuccess(res, { statusCode: 200, message: "Owner turfs fetched successfully", data: turfs });
});

const getById = asyncHandler(async (req: Request, res: Response) => {
  const turf = await turfService.getTurfById(String(req.params.id));
  return sendSuccess(res, { statusCode: 200, message: "Turf fetched successfully", data: turf });
});

const getSlots = asyncHandler(async (req: Request, res: Response) => {
  const date = typeof req.query.date === "string" ? req.query.date : undefined;
  const result = await turfService.getTurfSlots(String(req.params.id), date);
  return sendSuccess(res, { statusCode: 200, message: "Slot availability fetched successfully", data: result });
});

const create = asyncHandler(async (req: Request, res: Response) => {
  const turf = await turfService.createTurf(req.user!.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: "Turf created successfully", data: turf });
});

const update = asyncHandler(async (req: Request, res: Response) => {
  const turf = await turfService.updateTurf(String(req.params.id), req.user!, req.body);
  return sendSuccess(res, { statusCode: 200, message: "Turf updated successfully", data: turf });
});

const remove = asyncHandler(async (req: Request, res: Response) => {
  const result = await turfService.deleteTurf(String(req.params.id), req.user!);
  return sendSuccess(res, { statusCode: 200, message: "Turf deleted successfully", data: result });
});

export const turfController = {
  getMeta,
  listPublic,
  listAllAdmin,
  listMine,
  getById,
  getSlots,
  create,
  update,
  remove,
};
