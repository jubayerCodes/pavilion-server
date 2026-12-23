import { BookingStatus, PaymentStatus, Prisma, Role } from "@prisma/client";
import { prisma } from "../../config/prisma";
import type { AuthenticatedUser } from "../../types/express";
import { AppError } from "../../utils/AppError";
import { passUtils } from "../../utils/pass";
import { dhakaHourToDate, HOLD_DURATION_MINUTES, LEAD_TIME_MINUTES } from "../../utils/time";
import { paymentService } from "../payments/payment.service";
import { assertBookingTransition } from "./booking.stateMachine";
import type { CreateBookingInput } from "./booking.validation";

const BOOKING_INCLUDE = {
  turf: { select: { id: true, name: true, city: true, imageUrl: true, ownerId: true, pricePerHour: true } },
  player: { select: { id: true, name: true, email: true } },
  payment: true,
} as const;

type BookingWithRelations = Prisma.BookingGetPayload<{ include: typeof BOOKING_INCLUDE }>;

const toBookingDto = (b: BookingWithRelations) => ({
  id: b.id,
  turf: {
    id: b.turf.id,
    name: b.turf.name,
    city: b.turf.city,
    imageUrl: b.turf.imageUrl,
  },
  playerName: b.player.name,
  playerEmail: b.player.email,
  startsAt: b.startsAt.toISOString(),
  endsAt: b.endsAt.toISOString(),
  hours: b.hours as 1 | 2 | 3,
  totalPrice: b.totalPrice,
  status: b.status,
  notes: b.notes ?? undefined,
  holdExpiresAt: b.holdExpiresAt.toISOString(),
  createdAt: b.createdAt.toISOString(),
  payment: b.payment
    ? {
        id: b.payment.id,
        tranId: b.payment.tranId,
        amount: b.payment.amount,
        method: b.payment.method ?? undefined,
        status: b.payment.status,
        paidAt: b.payment.paidAt?.toISOString(),
        refundedAt: b.payment.refundedAt?.toISOString(),
        refundReason: b.payment.refundReason ?? undefined,
      }
    : undefined,
});

/**
 * Creates a PENDING booking inside a single prisma.$transaction:
 * 1. Validates active turf, not own turf, operating hours, 1-3 hours, 30-min lead time (U17).
 * 2. Lazily cancels expired overlapping PENDING holds so they release the exclusion constraint (U16).
 * 3. Calculates totalPrice = pricePerHour * hours on the server only (U11).
 * 4. Inserts Booking with 10-min holdExpiresAt; PostgreSQL tstzrange exclusion constraint blocks any race with 23P01 -> 409.
 */
const createBooking = async (playerId: string, input: CreateBookingInput) => {
  const startsAt = dhakaHourToDate(input.date, input.startHour);
  const endsAt = dhakaHourToDate(input.date, input.startHour + input.hours);
  const now = new Date();
  const leadCutoff = new Date(now.getTime() + LEAD_TIME_MINUTES * 60 * 1000);

  if (startsAt <= now) {
    throw new AppError(400, "You cannot book a time slot in the past.");
  }
  if (startsAt < leadCutoff) {
    throw new AppError(400, "Bookings close 30 minutes before the start time.");
  }

  const booking = await prisma.$transaction(async (tx) => {
    const turf = await tx.turf.findUnique({ where: { id: input.turfId } });
    if (!turf) throw new AppError(404, "Turf not found.");
    if (!turf.isActive) throw new AppError(400, "This turf is currently unavailable for bookings.");
    if (turf.ownerId === playerId) {
      throw new AppError(403, "You cannot book your own turf.");
    }
    if (input.startHour < turf.openHour || input.startHour + input.hours > turf.closeHour) {
      throw new AppError(400, "Selected hours are outside the turf's opening hours.");
    }

    // Lazy expiry: cancel expired overlapping PENDING holds before inserting
    await tx.booking.updateMany({
      where: {
        turfId: turf.id,
        status: BookingStatus.PENDING,
        holdExpiresAt: { lte: now },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
      data: { status: BookingStatus.CANCELLED },
    });

    const totalPrice = turf.pricePerHour * input.hours;
    const holdExpiresAt = new Date(now.getTime() + HOLD_DURATION_MINUTES * 60 * 1000);

    return tx.booking.create({
      data: {
        turfId: turf.id,
        playerId,
        startsAt,
        endsAt,
        hours: input.hours,
        totalPrice,
        status: BookingStatus.PENDING,
        notes: input.notes || null,
        holdExpiresAt,
      },
      include: BOOKING_INCLUDE,
    });
  });

  return toBookingDto(booking);
};

const getBookingById = async (id: string, actor: AuthenticatedUser) => {
  const booking = await prisma.booking.findUnique({ where: { id }, include: BOOKING_INCLUDE });
  if (!booking) throw new AppError(404, "Booking not found.");

  const isAllowed =
    actor.role === Role.ADMIN || booking.playerId === actor.id || booking.turf.ownerId === actor.id;
  if (!isAllowed) {
    throw new AppError(403, "You don't have access to this booking.");
  }

  return toBookingDto(booking);
};

const listMyBookings = async (playerId: string) => {
  const rows = await prisma.booking.findMany({
    where: { playerId },
    include: BOOKING_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toBookingDto);
};

const listOwnerBookings = async (ownerId: string) => {
  const rows = await prisma.booking.findMany({
    where: { turf: { ownerId } },
    include: BOOKING_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toBookingDto);
};

const listAllBookings = async (status?: BookingStatus) => {
  const rows = await prisma.booking.findMany({
    where: status ? { status } : undefined,
    include: BOOKING_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toBookingDto);
};

const updateBookingNotes = async (id: string, actor: AuthenticatedUser, notes: string) => {
  const booking = await prisma.booking.findUnique({ where: { id } });
  if (!booking) throw new AppError(404, "Booking not found.");
  if (booking.playerId !== actor.id && actor.role !== Role.ADMIN) {
    throw new AppError(403, "You can only edit notes on your own booking.");
  }
  if (booking.status !== BookingStatus.PENDING) {
    throw new AppError(400, "Notes can only be edited while a booking is pending payment.");
  }

  const updated = await prisma.booking.update({
    where: { id },
    data: { notes: notes || null },
    include: BOOKING_INCLUDE,
  });
  return toBookingDto(updated);
};

/**
 * Transitions booking status using the role-checked state machine (PRD F5).
 * Transaction 1 updates Booking + marks Payment REFUND_PENDING atomically;
 * after commit, executes the automated SSLCommerz refund outside the DB transaction (PRD F8 / U13).
 */
const transitionBookingStatus = async (
  id: string,
  actor: AuthenticatedUser,
  nextStatus: "APPROVED" | "COMPLETED" | "CANCELLED",
) => {
  const existing = await prisma.booking.findUnique({
    where: { id },
    include: BOOKING_INCLUDE,
  });
  if (!existing) throw new AppError(404, "Booking not found.");

  const { triggersRefund } = assertBookingTransition({
    currentStatus: existing.status,
    nextStatus,
    startsAt: existing.startsAt,
    playerId: existing.playerId,
    turfOwnerId: existing.turf.ownerId,
    actor,
  });

  const reason =
    actor.id === existing.turf.ownerId
      ? "Booking declined by turf owner"
      : actor.role === Role.ADMIN
        ? "Booking cancelled by admin"
        : "Booking cancelled by player";

  let paymentIdToRefund: string | null = null;

  await prisma.$transaction(async (tx) => {
    await tx.booking.update({
      where: { id: existing.id },
      data: { status: nextStatus },
    });

    if (triggersRefund && existing.payment && existing.payment.status === PaymentStatus.PAID) {
      await tx.payment.update({
        where: { id: existing.payment.id },
        data: {
          status: PaymentStatus.REFUND_PENDING,
          refundAmount: existing.payment.amount,
          refundReason: reason,
        },
      });
      paymentIdToRefund = existing.payment.id;
    }
  });

  // Trigger automated refund AFTER Transaction 1 commits so cancellation never blocks on gateway uptime
  if (paymentIdToRefund) {
    await paymentService.executeAutomatedRefund(paymentIdToRefund);
  }

  const refreshed = await prisma.booking.findUnique({ where: { id: existing.id }, include: BOOKING_INCLUDE });
  return toBookingDto(refreshed!);
};

const deleteBooking = async (id: string, actor: AuthenticatedUser) => {
  const existing = await prisma.booking.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, "Booking not found.");

  const isAdmin = actor.role === Role.ADMIN;
  if (!isAdmin && existing.playerId !== actor.id) {
    throw new AppError(403, "You can only delete your own booking.");
  }
  if (!isAdmin && existing.status !== BookingStatus.PENDING && existing.status !== BookingStatus.CANCELLED) {
    throw new AppError(400, "Only pending or cancelled bookings can be deleted.");
  }

  await prisma.booking.delete({ where: { id } });
  return { id };
};

const PASS_INCLUDE = {
  turf: {
    select: {
      id: true,
      name: true,
      city: true,
      address: true,
      sportType: true,
      surface: true,
      imageUrl: true,
      ownerId: true,
    },
  },
  player: { select: { id: true, name: true, email: true } },
  payment: true,
} as const;

type PassBookingRow = Prisma.BookingGetPayload<{ include: typeof PASS_INCLUDE }>;

const toEntryPassDto = (b: PassBookingRow, gateCode: string, signature: string) => ({
  bookingId: b.id,
  gateCode,
  signature,
  verifyPath: `/verify-pass/${b.id}?sig=${signature}`,
  status: b.status,
  startsAt: b.startsAt.toISOString(),
  endsAt: b.endsAt.toISOString(),
  hours: b.hours as 1 | 2 | 3,
  totalPrice: b.totalPrice,
  playerName: b.player.name,
  playerEmail: b.player.email,
  turf: {
    id: b.turf.id,
    name: b.turf.name,
    city: b.turf.city,
    address: b.turf.address,
    sportType: b.turf.sportType,
    surface: b.turf.surface,
    imageUrl: b.turf.imageUrl,
  },
  payment: {
    tranId: b.payment!.tranId,
    amount: b.payment!.amount,
    method: b.payment!.method ?? undefined,
    status: b.payment!.status,
    paidAt: b.payment!.paidAt?.toISOString(),
  },
});

/** Issues a signed Entry Pass for a booking whose payment is cleared. */
const getBookingPass = async (id: string, actor: AuthenticatedUser) => {
  const booking = await prisma.booking.findUnique({ where: { id }, include: PASS_INCLUDE });
  if (!booking) throw new AppError(404, "Booking not found.");

  const isPlayer = booking.playerId === actor.id;
  const isOwner = booking.turf.ownerId === actor.id;
  const isAdmin = actor.role === Role.ADMIN;
  if (!isPlayer && !isOwner && !isAdmin) {
    throw new AppError(403, "You do not have permission to view this entry pass.");
  }

  if (!booking.payment || !passUtils.isPassEligible(booking.status, booking.payment.status)) {
    throw new AppError(400, "Entry pass is only available once payment is cleared and the booking is active.");
  }

  const startsAtIso = booking.startsAt.toISOString();
  const { signature, gateCode } = passUtils.signBookingPass(booking.id, booking.payment.tranId, startsAtIso);
  return toEntryPassDto(booking, gateCode, signature);
};

/** Public gate-door verification endpoint: validates HMAC signature and live booking/payment status. */
const verifyBookingPass = async (id: string, sig: string) => {
  const booking = await prisma.booking.findUnique({ where: { id }, include: PASS_INCLUDE });
  if (!booking || !booking.payment) {
    return { valid: false, reason: "No paid booking found for this pass.", pass: null };
  }

  const startsAtIso = booking.startsAt.toISOString();
  const isAuthentic = passUtils.verifyBookingPassSignature(booking.id, booking.payment.tranId, startsAtIso, sig);
  if (!isAuthentic) {
    return { valid: false, reason: "Invalid or tampered pass signature.", pass: null };
  }

  const { signature, gateCode } = passUtils.signBookingPass(booking.id, booking.payment.tranId, startsAtIso);
  const pass = toEntryPassDto(booking, gateCode, signature);

  if (booking.status === BookingStatus.CANCELLED) {
    return { valid: false, reason: "This booking was cancelled and is no longer valid for entry.", pass };
  }
  if (booking.payment.status !== PaymentStatus.PAID) {
    return { valid: false, reason: "Payment is not cleared (refunded or unpaid).", pass };
  }

  const reason =
    booking.status === BookingStatus.APPROVED
      ? "Confirmed match entry pass."
      : booking.status === BookingStatus.COMPLETED
        ? "Verified match pass (session completed)."
        : "Payment cleared — awaiting turf owner approval.";

  return { valid: true, reason, pass };
};

export const bookingService = {
  createBooking,
  getBookingById,
  listMyBookings,
  listOwnerBookings,
  listAllBookings,
  updateBookingNotes,
  transitionBookingStatus,
  deleteBooking,
  getBookingPass,
  verifyBookingPass,
};
