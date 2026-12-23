import { BookingStatus, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../../types/express";
import { AppError } from "../../utils/AppError";

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

interface TransitionContext {
  currentStatus: BookingStatus;
  nextStatus: "APPROVED" | "COMPLETED" | "CANCELLED";
  startsAt: Date;
  playerId: string;
  turfOwnerId: string;
  actor: AuthenticatedUser;
}

/**
 * Role-checked booking state machine (PRD F5).
 * Enforces both valid status transitions and role/time business rules.
 */
export const assertBookingTransition = (ctx: TransitionContext): { triggersRefund: boolean } => {
  const { currentStatus, nextStatus, startsAt, playerId, turfOwnerId, actor } = ctx;
  const isAdmin = actor.role === Role.ADMIN;
  const isPlayer = actor.id === playerId;
  const isTurfOwner = actor.id === turfOwnerId;
  const now = new Date();

  if (currentStatus === BookingStatus.COMPLETED || currentStatus === BookingStatus.CANCELLED) {
    throw new AppError(400, `Cannot change status of a ${currentStatus.toLowerCase()} booking.`);
  }

  // PENDING -> CANCELLED (booking owner or admin)
  if (currentStatus === BookingStatus.PENDING && nextStatus === BookingStatus.CANCELLED) {
    if (!isPlayer && !isAdmin) {
      throw new AppError(403, "Only the player who booked or an admin can cancel a pending booking.");
    }
    return { triggersRefund: false };
  }

  // PAID -> APPROVED (turf owner or admin)
  if (currentStatus === BookingStatus.PAID && nextStatus === BookingStatus.APPROVED) {
    if (!isTurfOwner && !isAdmin) {
      throw new AppError(403, "Only the turf owner or an admin can approve a paid booking.");
    }
    return { triggersRefund: false };
  }

  // PAID -> CANCELLED (turf owner decline, booking owner cancel, or admin) -> auto-refund
  if (currentStatus === BookingStatus.PAID && nextStatus === BookingStatus.CANCELLED) {
    if (!isTurfOwner && !isPlayer && !isAdmin) {
      throw new AppError(403, "You don't have permission to cancel this booking.");
    }
    return { triggersRefund: true };
  }

  // APPROVED -> COMPLETED (turf owner or admin, only on/after slot start time)
  if (currentStatus === BookingStatus.APPROVED && nextStatus === BookingStatus.COMPLETED) {
    if (!isTurfOwner && !isAdmin) {
      throw new AppError(403, "Only the turf owner or an admin can mark a booking completed.");
    }
    if (now < startsAt) {
      throw new AppError(400, "A booking can only be marked completed on or after its start time.");
    }
    return { triggersRefund: false };
  }

  // APPROVED -> CANCELLED (admin anytime, or player > 24 hours before start) -> auto-refund
  if (currentStatus === BookingStatus.APPROVED && nextStatus === BookingStatus.CANCELLED) {
    if (isAdmin) {
      return { triggersRefund: true };
    }
    if (isPlayer) {
      if (startsAt.getTime() - now.getTime() < TWENTY_FOUR_HOURS_MS) {
        throw new AppError(400, "Approved bookings can only be cancelled at least 24 hours before kickoff.");
      }
      return { triggersRefund: true };
    }
    throw new AppError(403, "Only an admin or the player (24h+ before start) can cancel an approved booking.");
  }

  throw new AppError(400, `Invalid status transition from ${currentStatus} to ${nextStatus}.`);
};
