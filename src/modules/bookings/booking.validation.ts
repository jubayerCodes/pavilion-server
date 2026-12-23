import { z } from "zod";

export const bookingIdParamSchema = z.object({
  id: z.string().min(1, "Booking ID is required"),
});

export const createBookingSchema = z.object({
  turfId: z.string().min(1, "Turf ID is required"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
  startHour: z.coerce.number().int().min(0).max(23),
  hours: z.coerce.number().int().min(1, "Minimum booking is 1 hour").max(3, "You can book up to 3 hours at a time"),
  notes: z.string().trim().max(200, "Notes cannot exceed 200 characters").optional(),
});

export const updateBookingNotesSchema = z.object({
  notes: z.string().trim().max(200, "Notes cannot exceed 200 characters"),
});

export const updateBookingStatusSchema = z.object({
  status: z.enum(["APPROVED", "COMPLETED", "CANCELLED"]),
});

export const listAdminBookingsQuerySchema = z.object({
  status: z.enum(["PENDING", "PAID", "APPROVED", "COMPLETED", "CANCELLED"]).optional(),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type UpdateBookingNotesInput = z.infer<typeof updateBookingNotesSchema>;
export type UpdateBookingStatusInput = z.infer<typeof updateBookingStatusSchema>;
