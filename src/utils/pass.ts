import crypto from "crypto";
import { BookingStatus, PaymentStatus } from "@prisma/client";
import { env } from "../config/env";

const PASS_SIGNATURE_HEX_LEN = 24;

/** Computes a deterministic, tamper-proof HMAC-SHA256 signature & human-readable gate code for a paid booking. */
const signBookingPass = (bookingId: string, tranId: string, startsAtIso: string) => {
  const payload = `pavilion-pass:v1:${bookingId}:${tranId}:${startsAtIso}`;
  const digest = crypto.createHmac("sha256", env.JWT_SECRET).update(payload).digest("hex");
  const signature = digest.slice(0, PASS_SIGNATURE_HEX_LEN);
  const codeRaw = digest.slice(0, 8).toUpperCase();
  const gateCode = `PAV-${codeRaw.slice(0, 4)}-${codeRaw.slice(4, 8)}`;
  return { signature, gateCode };
};

/** Constant-time HMAC verification so forged or tampered gate URLs are rejected safely. */
const verifyBookingPassSignature = (
  bookingId: string,
  tranId: string,
  startsAtIso: string,
  providedSig: string,
): boolean => {
  if (!providedSig || providedSig.length !== PASS_SIGNATURE_HEX_LEN) return false;
  const { signature } = signBookingPass(bookingId, tranId, startsAtIso);
  const a = Buffer.from(signature, "utf8");
  const b = Buffer.from(providedSig, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/** Entry passes are issued once payment is cleared (PAID) and booking is PAID, APPROVED, or COMPLETED. */
const isPassEligible = (bookingStatus: BookingStatus, paymentStatus?: PaymentStatus | null): boolean => {
  if (paymentStatus !== PaymentStatus.PAID) return false;
  return (
    bookingStatus === BookingStatus.PAID ||
    bookingStatus === BookingStatus.APPROVED ||
    bookingStatus === BookingStatus.COMPLETED
  );
};

export const passUtils = {
  signBookingPass,
  verifyBookingPassSignature,
  isPassEligible,
};
