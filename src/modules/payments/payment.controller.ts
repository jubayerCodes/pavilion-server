import type { Request, Response } from "express";
import { env } from "../../config/env";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/apiResponse";
import { paymentService } from "./payment.service";

const init = asyncHandler(async (req: Request, res: Response) => {
  const result = await paymentService.initPayment(req.body.bookingId, req.user!);
  return sendSuccess(res, { statusCode: 201, message: "SSLCommerz payment session created", data: result });
});

/** Public SSLCommerz browser redirect callback: verifies server-side then redirects to client result page. */
const handleSuccess = asyncHandler(async (req: Request, res: Response) => {
  const valId = String(req.body?.val_id || req.query?.val_id || "");
  const tranId = String(req.body?.tran_id || req.query?.tran_id || "");

  try {
    if (valId) {
      await paymentService.verifyAndConfirmPayment(valId, tranId);
    }
  } catch (err) {
    console.error("SSLCommerz success verification error:", err);
  }

  return res.redirect(302, `${env.CLIENT_URL}/payment/result?tranId=${encodeURIComponent(tranId)}`);
});

const handleFail = asyncHandler(async (req: Request, res: Response) => {
  const tranId = String(req.body?.tran_id || req.query?.tran_id || "");
  if (tranId) await paymentService.markPaymentFailedOrCancelled(tranId, "FAILED");
  return res.redirect(302, `${env.CLIENT_URL}/payment/result?tranId=${encodeURIComponent(tranId)}`);
});

const handleCancel = asyncHandler(async (req: Request, res: Response) => {
  const tranId = String(req.body?.tran_id || req.query?.tran_id || "");
  if (tranId) await paymentService.markPaymentFailedOrCancelled(tranId, "CANCELLED");
  return res.redirect(302, `${env.CLIENT_URL}/payment/result?tranId=${encodeURIComponent(tranId)}`);
});

/** Server-to-server IPN backup verification from SSLCommerz. */
const handleIpn = asyncHandler(async (req: Request, res: Response) => {
  const valId = String(req.body?.val_id || "");
  const tranId = String(req.body?.tran_id || "");
  if (valId) {
    await paymentService.verifyAndConfirmPayment(valId, tranId);
  }
  return sendSuccess(res, { statusCode: 200, message: "IPN processed", data: { tranId } });
});

const getStatus = asyncHandler(async (req: Request, res: Response) => {
  const payment = await paymentService.getPaymentStatus(String(req.params.tranId), req.user!);
  return sendSuccess(res, { statusCode: 200, message: "Payment status fetched", data: payment });
});

const listMine = asyncHandler(async (req: Request, res: Response) => {
  const payments = await paymentService.listMyPayments(req.user!.id);
  return sendSuccess(res, { statusCode: 200, message: "Your payments fetched successfully", data: payments });
});

const listAll = asyncHandler(async (_req: Request, res: Response) => {
  const payments = await paymentService.listAllPayments();
  return sendSuccess(res, { statusCode: 200, message: "All payments fetched successfully", data: payments });
});

const retryRefund = asyncHandler(async (req: Request, res: Response) => {
  const payment = await paymentService.retryRefund(String(req.params.id));
  return sendSuccess(res, { statusCode: 200, message: "Refund retry executed", data: payment });
});

export const paymentController = {
  init,
  handleSuccess,
  handleFail,
  handleCancel,
  handleIpn,
  getStatus,
  listMine,
  listAll,
  retryRefund,
};
