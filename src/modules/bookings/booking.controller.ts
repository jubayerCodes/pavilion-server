import type { Request, Response } from "express";
import type { BookingStatus } from "@prisma/client";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/apiResponse";
import { bookingService } from "./booking.service";

const create = asyncHandler(async (req: Request, res: Response) => {
  const booking = await bookingService.createBooking(req.user!.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: "Booking slot held for 10 minutes", data: booking });
});

const getById = asyncHandler(async (req: Request, res: Response) => {
  const booking = await bookingService.getBookingById(String(req.params.id), req.user!);
  return sendSuccess(res, { statusCode: 200, message: "Booking fetched successfully", data: booking });
});

const listMine = asyncHandler(async (req: Request, res: Response) => {
  const bookings = await bookingService.listMyBookings(req.user!.id);
  return sendSuccess(res, { statusCode: 200, message: "Your bookings fetched successfully", data: bookings });
});

const listOwner = asyncHandler(async (req: Request, res: Response) => {
  const bookings = await bookingService.listOwnerBookings(req.user!.id);
  return sendSuccess(res, { statusCode: 200, message: "Owner booking requests fetched successfully", data: bookings });
});

const listAll = asyncHandler(async (req: Request, res: Response) => {
  const status = typeof req.query.status === "string" ? (req.query.status as BookingStatus) : undefined;
  const bookings = await bookingService.listAllBookings(status);
  return sendSuccess(res, { statusCode: 200, message: "All bookings fetched successfully", data: bookings });
});

const updateNotes = asyncHandler(async (req: Request, res: Response) => {
  const booking = await bookingService.updateBookingNotes(String(req.params.id), req.user!, req.body.notes);
  return sendSuccess(res, { statusCode: 200, message: "Booking notes updated", data: booking });
});

const updateStatus = asyncHandler(async (req: Request, res: Response) => {
  const booking = await bookingService.transitionBookingStatus(String(req.params.id), req.user!, req.body.status);
  return sendSuccess(res, { statusCode: 200, message: `Booking status updated to ${booking.status}`, data: booking });
});

const remove = asyncHandler(async (req: Request, res: Response) => {
  const result = await bookingService.deleteBooking(String(req.params.id), req.user!);
  return sendSuccess(res, { statusCode: 200, message: "Booking deleted successfully", data: result });
});

const getPass = asyncHandler(async (req: Request, res: Response) => {
  const pass = await bookingService.getBookingPass(String(req.params.id), req.user!);
  return sendSuccess(res, { statusCode: 200, message: "Entry pass fetched successfully", data: pass });
});

const verifyPass = asyncHandler(async (req: Request, res: Response) => {
  const sig = typeof req.query.sig === "string" ? req.query.sig : "";
  const result = await bookingService.verifyBookingPass(String(req.params.id), sig);
  return sendSuccess(res, {
    statusCode: 200,
    message: result.valid ? "Entry pass is authentic and valid" : "Entry pass verification failed",
    data: result,
  });
});

export const bookingController = {
  create,
  getById,
  listMine,
  listOwner,
  listAll,
  updateNotes,
  updateStatus,
  remove,
  getPass,
  verifyPass,
};
