import crypto from "crypto";
import { BookingStatus, PaymentStatus, Prisma, Role } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { sslcommerzClient } from "../../config/sslcommerz";
import type { AuthenticatedUser } from "../../types/express";
import { AppError } from "../../utils/AppError";

const PAYMENT_INCLUDE = {
  booking: {
    include: {
      turf: { select: { id: true, name: true, city: true, imageUrl: true, ownerId: true } },
      player: { select: { id: true, name: true, email: true } },
    },
  },
} as const;

type PaymentWithRelations = Prisma.PaymentGetPayload<{ include: typeof PAYMENT_INCLUDE }>;

const toPaymentDto = (p: PaymentWithRelations) => ({
  id: p.id,
  tranId: p.tranId,
  amount: p.amount,
  currency: p.currency,
  method: p.method ?? undefined,
  status: p.status,
  paidAt: p.paidAt?.toISOString(),
  refundedAt: p.refundedAt?.toISOString(),
  refundReason: p.refundReason ?? undefined,
  refundRefId: p.refundRefId ?? undefined,
  booking: {
    id: p.booking.id,
    turf: {
      id: p.booking.turf.id,
      name: p.booking.turf.name,
      city: p.booking.turf.city,
      imageUrl: p.booking.turf.imageUrl,
    },
    playerName: p.booking.player.name,
    playerEmail: p.booking.player.email,
    startsAt: p.booking.startsAt.toISOString(),
    endsAt: p.booking.endsAt.toISOString(),
    hours: p.booking.hours,
    totalPrice: p.booking.totalPrice,
    status: p.booking.status,
    createdAt: p.booking.createdAt.toISOString(),
  },
});

const generateTranId = () => `PAV-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

/**
 * Initiates SSLCommerz sandbox checkout for a player's PENDING booking.
 * Transaction rollback boundary (PRD D22): if SSLCommerz init fails, the Payment row rolls back cleanly.
 */
const initPayment = async (bookingId: string, actor: AuthenticatedUser) => {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      turf: { select: { name: true, city: true } },
      payment: true,
    },
  });

  if (!booking) throw new AppError(404, "Booking not found.");
  if (booking.playerId !== actor.id) {
    throw new AppError(403, "You can only pay for your own booking.");
  }
  if (booking.status !== BookingStatus.PENDING) {
    throw new AppError(400, `Cannot pay for a booking that is already ${booking.status.toLowerCase()}.`);
  }
  if (booking.holdExpiresAt <= new Date()) {
    await prisma.booking.update({
      where: { id: booking.id },
      data: { status: BookingStatus.CANCELLED },
    });
    throw new AppError(410, "Your hold expired. Choose a time again.");
  }

  const tranId = generateTranId();

  // Create/replace PENDING Payment row inside a transaction; if gateway init throws, Prisma rolls back.
  const session = await prisma.$transaction(async (tx) => {
    if (booking.payment) {
      await tx.payment.update({
        where: { id: booking.payment.id },
        data: {
          tranId,
          amount: booking.totalPrice,
          status: PaymentStatus.PENDING,
          valId: null,
          bankTranId: null,
          method: null,
        },
      });
    } else {
      await tx.payment.create({
        data: {
          bookingId: booking.id,
          userId: actor.id,
          tranId,
          amount: booking.totalPrice,
          currency: "BDT",
          status: PaymentStatus.PENDING,
        },
      });
    }

    return sslcommerzClient.initSession({
      tranId,
      amount: booking.totalPrice,
      productName: `${booking.turf.name} (${booking.hours}h)`,
      customerName: actor.name,
      customerEmail: actor.email,
      customerCity: booking.turf.city,
    });
  });

  return { gatewayUrl: session.gatewayUrl, tranId };
};

/**
 * Executes an automated SSLCommerz refund outside any DB transaction (PRD F8 / decision U13).
 * Safe to retry idempotently because it reuses the same deterministic refe_id per payment.
 */
const executeAutomatedRefund = async (paymentId: string) => {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) throw new AppError(404, "Payment not found.");

  const refundAmount = payment.refundAmount ?? payment.amount;
  const refundRemarks = payment.refundReason || "Booking cancelled on Pavilion";
  const refeId = `REF-${payment.tranId}`;

  if (!payment.bankTranId) {
    return prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.REFUND_FAILED,
        refundReason: "Missing bank_tran_id from gateway verification.",
      },
    });
  }

  try {
    const res = await sslcommerzClient.initiateRefund({
      bankTranId: payment.bankTranId,
      refundAmount,
      refundRemarks,
      refeId,
    });

    const statusUpper = String(res.status || "").toUpperCase();
    if (statusUpper === "SUCCESS") {
      return prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.REFUNDED,
          refundRefId: res.refund_ref_id ?? payment.refundRefId,
          refundAmount,
          refundedAt: new Date(),
        },
      });
    }
    if (statusUpper === "PROCESSING") {
      return prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.REFUND_PENDING,
          refundRefId: res.refund_ref_id ?? payment.refundRefId,
          refundAmount,
        },
      });
    }

    return prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.REFUND_FAILED,
        refundReason: res.errorReason || `Gateway refund status: ${res.status || "FAILED"}`,
      },
    });
  } catch (err) {
    return prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.REFUND_FAILED,
        refundReason: err instanceof Error ? err.message : "Automated refund request failed.",
      },
    });
  }
};

/**
 * Verifies a payment directly with SSLCommerz's Validation API, then atomically confirms
 * Payment + Booking in one prisma.$transaction (idempotent for success + IPN).
 * Also enforces the late-payment rule (decision U18): re-activate if free, else auto-refund.
 */
const verifyAndConfirmPayment = async (valId: string, tranIdFromBody?: string) => {
  // 1. Network call BEFORE opening any DB transaction (PRD D22)
  const verified = await sslcommerzClient.validateTransaction(valId);
  const status = String(verified.status || "").toUpperCase();
  const tranId = verified.tran_id || tranIdFromBody;

  if (!tranId || (status !== "VALID" && status !== "VALIDATED")) {
    throw new AppError(400, "SSLCommerz transaction validation failed.");
  }

  let refundPaymentId: string | null = null;

  await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { tranId },
      include: { booking: true },
    });

    if (!payment) throw new AppError(404, "Payment record not found.");

    // Idempotent: if already confirmed (e.g. IPN + success both arrived), no-op
    if (payment.status === PaymentStatus.PAID || payment.status === PaymentStatus.REFUNDED) {
      return;
    }

    const paidAmount = Math.round(Number(verified.amount));
    if (paidAmount !== payment.booking.totalPrice || verified.currency !== "BDT") {
      throw new AppError(400, "Verified payment amount or currency does not match booking total.");
    }

    const paymentDetails = {
      valId: verified.val_id || valId,
      bankTranId: verified.bank_tran_id || null,
      method: verified.card_issuer || verified.card_type || "SSLCommerz",
      gatewayPayload: verified as Prisma.InputJsonValue,
      paidAt: new Date(),
    };

    const now = new Date();
    const isLateOrCancelled =
      payment.booking.status === BookingStatus.CANCELLED || payment.booking.holdExpiresAt <= now;

    if (isLateOrCancelled) {
      // Late-payment rule (U18): check if slot is still free; if taken, auto-refund!
      const conflict = await tx.booking.findFirst({
        where: {
          turfId: payment.booking.turfId,
          id: { not: payment.booking.id },
          status: { not: BookingStatus.CANCELLED },
          startsAt: { lt: payment.booking.endsAt },
          endsAt: { gt: payment.booking.startsAt },
          OR: [
            { status: { not: BookingStatus.PENDING } },
            { holdExpiresAt: { gt: now } },
          ],
        },
      });

      if (conflict) {
        await tx.booking.update({
          where: { id: payment.booking.id },
          data: { status: BookingStatus.CANCELLED },
        });
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            ...paymentDetails,
            status: PaymentStatus.REFUND_PENDING,
            refundAmount: payment.amount,
            refundReason: "Hold expired and slot was booked by another player (automatic refund).",
          },
        });
        refundPaymentId = payment.id;
        return;
      }
    }

    // Normal path (or late payment where slot is still free): confirm both atomically
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        ...paymentDetails,
        status: PaymentStatus.PAID,
      },
    });
    await tx.booking.update({
      where: { id: payment.booking.id },
      data: { status: BookingStatus.PAID },
    });
  });

  if (refundPaymentId) {
    await executeAutomatedRefund(refundPaymentId);
  }

  return { tranId };
};

const markPaymentFailedOrCancelled = async (tranId: string, nextStatus: "FAILED" | "CANCELLED") => {
  const payment = await prisma.payment.findUnique({ where: { tranId } });
  if (!payment || payment.status === PaymentStatus.PAID) return;

  await prisma.payment.update({
    where: { id: payment.id },
    data: { status: nextStatus === "FAILED" ? PaymentStatus.FAILED : PaymentStatus.CANCELLED },
  });
};

const getPaymentStatus = async (tranId: string, actor: AuthenticatedUser) => {
  let payment = await prisma.payment.findUnique({
    where: { tranId },
    include: PAYMENT_INCLUDE,
  });

  if (!payment) throw new AppError(404, "Payment not found.");
  if (actor.role !== Role.ADMIN && payment.userId !== actor.id && payment.booking.turf.ownerId !== actor.id) {
    throw new AppError(403, "You don't have access to this payment record.");
  }

  // On-demand refund status sync for REFUND_PENDING (no cron job — PRD F8)
  if (payment.status === PaymentStatus.REFUND_PENDING && payment.refundRefId) {
    const query = await sslcommerzClient.queryRefundStatus(payment.refundRefId);
    if (query && String(query.status || "").toUpperCase() === "REFUNDED") {
      payment = await prisma.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.REFUNDED, refundedAt: new Date() },
        include: PAYMENT_INCLUDE,
      });
    }
  }

  return toPaymentDto(payment);
};

const listMyPayments = async (userId: string) => {
  const rows = await prisma.payment.findMany({
    where: { userId },
    include: PAYMENT_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toPaymentDto);
};

const listAllPayments = async () => {
  const rows = await prisma.payment.findMany({
    include: PAYMENT_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toPaymentDto);
};

const retryRefund = async (paymentId: string) => {
  const existing = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!existing) throw new AppError(404, "Payment not found.");
  if (existing.status !== PaymentStatus.REFUND_FAILED && existing.status !== PaymentStatus.REFUND_PENDING) {
    throw new AppError(400, "Only failed or pending refunds can be retried.");
  }
  await executeAutomatedRefund(paymentId);
  const refreshed = await prisma.payment.findUnique({ where: { id: paymentId }, include: PAYMENT_INCLUDE });
  return toPaymentDto(refreshed!);
};

export const paymentService = {
  initPayment,
  verifyAndConfirmPayment,
  markPaymentFailedOrCancelled,
  executeAutomatedRefund,
  getPaymentStatus,
  listMyPayments,
  listAllPayments,
  retryRefund,
};
