import { z } from "zod";

export const initPaymentSchema = z.object({
  bookingId: z.string().min(1, "Booking ID is required"),
});

export const tranIdParamSchema = z.object({
  tranId: z.string().min(1, "Transaction ID is required"),
});

export const paymentIdParamSchema = z.object({
  id: z.string().min(1, "Payment ID is required"),
});
