import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validate } from "../../middlewares/validate";
import { paymentController } from "./payment.controller";
import { initPaymentSchema, paymentIdParamSchema, tranIdParamSchema } from "./payment.validation";

export const paymentRoutes = Router();

// Public SSLCommerz callbacks (never rely on user cookies; verified via SSLCommerz Validation API)
paymentRoutes.post("/success", paymentController.handleSuccess);
paymentRoutes.post("/fail", paymentController.handleFail);
paymentRoutes.post("/cancel", paymentController.handleCancel);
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
