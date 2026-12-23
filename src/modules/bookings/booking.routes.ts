import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validate } from "../../middlewares/validate";
import { bookingController } from "./booking.controller";
import {
  bookingIdParamSchema,
  createBookingSchema,
  listAdminBookingsQuerySchema,
  updateBookingNotesSchema,
  updateBookingStatusSchema,
} from "./booking.validation";

export const bookingRoutes = Router();

// Public gate-door pass verification (HMAC-SHA256 verified, no login required for gate staff)
bookingRoutes.get("/:id/verify-pass", validate({ params: bookingIdParamSchema }), bookingController.verifyPass);

bookingRoutes.use(authenticate);

bookingRoutes.post("/", validate({ body: createBookingSchema }), bookingController.create);
bookingRoutes.get("/me", bookingController.listMine);
bookingRoutes.get("/owner", authorize(Role.OWNER, Role.ADMIN), bookingController.listOwner);
bookingRoutes.get(
  "/",
  authorize(Role.ADMIN),
  validate({ query: listAdminBookingsQuerySchema }),
  bookingController.listAll,
);

bookingRoutes.get("/:id/pass", validate({ params: bookingIdParamSchema }), bookingController.getPass);
bookingRoutes.get("/:id", validate({ params: bookingIdParamSchema }), bookingController.getById);
bookingRoutes.patch(
  "/:id",
  validate({ params: bookingIdParamSchema, body: updateBookingNotesSchema }),
  bookingController.updateNotes,
);
bookingRoutes.patch(
  "/:id/status",
  validate({ params: bookingIdParamSchema, body: updateBookingStatusSchema }),
  bookingController.updateStatus,
);
bookingRoutes.delete("/:id", validate({ params: bookingIdParamSchema }), bookingController.remove);
