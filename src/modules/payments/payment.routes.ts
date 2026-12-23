import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validate } from "../../middlewares/validate";
import { paymentController } from "./payment.controller";
import { initPaymentSchema, paymentIdParamSchema, tranIdParamSchema } from "./payment.validation";

export const paymentRoutes = Router();

// Public SSLCommerz IPN callback (success/fail/cancel are registered in app.ts from env paths)
paymentRoutes.post("/ipn", paymentController.handleIpn);

// Authenticated payment endpoints
paymentRoutes.post("/init", authenticate, validate({ body: initPaymentSchema }), paymentController.init);
paymentRoutes.get("/me", authenticate, paymentController.listMine);
paymentRoutes.get(
  "/status/:tranId",
  authenticate,
  validate({ params: tranIdParamSchema }),
  paymentController.getStatus,
);

// Admin payment ledger & manual retry for failed automated refunds
paymentRoutes.get("/", authenticate, authorize(Role.ADMIN), paymentController.listAll);
paymentRoutes.post(
  "/:id/retry-refund",
  authenticate,
  authorize(Role.ADMIN),
  validate({ params: paymentIdParamSchema }),
  paymentController.retryRefund,
);
