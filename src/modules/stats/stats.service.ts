import { BookingStatus, PaymentStatus } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { lastNDhakaDays, startOfDhakaMonth, toDhakaDateKey } from "../../utils/time";

const REVENUE_DAYS = 14;

const STATUS_META: Record<BookingStatus, { label: string; fill: string }> = {
  APPROVED: { label: "Approved", fill: "#059669" },
  PAID: { label: "Paid", fill: "#2563eb" },
  COMPLETED: { label: "Completed", fill: "#0d9488" },
  PENDING: { label: "Pending", fill: "#d97706" },
  CANCELLED: { label: "Cancelled", fill: "#dc2626" },
};

const BOOKING_INCLUDE = {
  turf: {
    select: {
      id: true,
      name: true,
      city: true,
      address: true,
      sportType: true,
      imageUrl: true,
      pricePerHour: true,
    },
  },
  player: {
    select: { id: true, name: true, email: true },
  },
  payment: {
    select: {
      id: true,
      tranId: true,
      amount: true,
      currency: true,
      method: true,
      status: true,
      paidAt: true,
      refundRefId: true,
      refundAmount: true,
      refundReason: true,
      refundedAt: true,
    },
  },
} as const;

const PAYMENT_INCLUDE = {
  user: { select: { id: true, name: true, email: true } },
  booking: {
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      hours: true,
      status: true,
      createdAt: true,
      turf: { select: { id: true, name: true, city: true, sportType: true } },
    },
  },
} as const;

/** Maps a Prisma booking row into the uniform client Booking shape. */
const mapBooking = <T extends { player: { name: string; email: string } }>(row: T) => {
  const { player, ...rest } = row;
  return {
    ...rest,
    playerName: player.name,
    playerEmail: player.email,
  };
};

/** Shared DRY helper: buckets PAID payments into a 14-day Asia/Dhaka revenue series. */
const buildRevenueSeries = (payments: { amount: number; paidAt: Date | null; createdAt: Date }[]) => {
  const days = lastNDhakaDays(REVENUE_DAYS);
  const totals = new Map<string, number>();

  for (const p of payments) {
    const key = toDhakaDateKey(p.paidAt ?? p.createdAt);
    totals.set(key, (totals.get(key) ?? 0) + p.amount);
  }

  return days.map((d) => ({
    date: d.label,
    revenue: totals.get(d.key) ?? 0,
  }));
};

/** Real database stats + next booking + recent 5 bookings for the logged-in player. */
const getPlayerStats = async (playerId: string) => {
  const now = new Date();

  const [total, upcoming, completed, spentAgg, nextBooking, recentBookings] = await Promise.all([
    prisma.booking.count({ where: { playerId } }),
    prisma.booking.count({
      where: {
        playerId,
        status: { in: [BookingStatus.PAID, BookingStatus.APPROVED] },
        startsAt: { gte: now },
      },
    }),
    prisma.booking.count({
      where: { playerId, status: BookingStatus.COMPLETED },
    }),
    prisma.payment.aggregate({
      where: { userId: playerId, status: PaymentStatus.PAID },
      _sum: { amount: true },
    }),
    prisma.booking.findFirst({
      where: {
        playerId,
        status: { in: [BookingStatus.PAID, BookingStatus.APPROVED] },
        startsAt: { gte: now },
      },
      include: BOOKING_INCLUDE,
      orderBy: { startsAt: "asc" },
    }),
    prisma.booking.findMany({
      where: { playerId },
      include: BOOKING_INCLUDE,
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ]);

  return {
    summary: {
      total,
      upcoming,
      completed,
      spent: spentAgg._sum.amount ?? 0,
    },
    nextBooking: nextBooking ? mapBooking(nextBooking) : null,
    recentBookings: recentBookings.map(mapBooking),
  };
};

/** Real database stats, 14-day revenue chart, pending approvals & paid ledger for an owner. */
const getOwnerStats = async (ownerId: string) => {
  const monthStart = startOfDhakaMonth();
  const seriesStart = lastNDhakaDays(REVENUE_DAYS)[0]!.startUtc;
  const ownerBookingFilter = { turf: { ownerId } };
  const ownerPaidPaymentFilter = { status: PaymentStatus.PAID, booking: { turf: { ownerId } } };

  const [
    turfsCount,
    pendingApprovalsCount,
    monthBookingsCount,
    monthRevenueAgg,
    totalRevenueAgg,
    paidBookingsCount,
    recentPaidForChart,
    pendingRequests,
    paidPayments,
  ] = await Promise.all([
    prisma.turf.count({ where: { ownerId } }),
    prisma.booking.count({ where: { ...ownerBookingFilter, status: BookingStatus.PAID } }),
    prisma.booking.count({
      where: {
        ...ownerBookingFilter,
        status: { in: [BookingStatus.PAID, BookingStatus.APPROVED, BookingStatus.COMPLETED] },
        createdAt: { gte: monthStart },
      },
    }),
    prisma.payment.aggregate({
      where: { ...ownerPaidPaymentFilter, paidAt: { gte: monthStart } },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: ownerPaidPaymentFilter,
      _sum: { amount: true },
    }),
    prisma.payment.count({ where: ownerPaidPaymentFilter }),
    prisma.payment.findMany({
      where: { ...ownerPaidPaymentFilter, paidAt: { gte: seriesStart } },
      select: { amount: true, paidAt: true, createdAt: true },
    }),
    prisma.booking.findMany({
      where: { ...ownerBookingFilter, status: BookingStatus.PAID },
      include: BOOKING_INCLUDE,
      orderBy: { startsAt: "asc" },
      take: 5,
    }),
    prisma.payment.findMany({
      where: ownerPaidPaymentFilter,
      include: PAYMENT_INCLUDE,
      orderBy: { paidAt: "desc" },
      take: 25,
    }),
  ]);

  return {
    summary: {
      turfs: turfsCount,
      pendingApprovals: pendingApprovalsCount,
      monthBookings: monthBookingsCount,
      monthRevenue: monthRevenueAgg._sum.amount ?? 0,
      totalRevenue: totalRevenueAgg._sum.amount ?? 0,
      paidBookings: paidBookingsCount,
    },
    revenueSeries: buildRevenueSeries(recentPaidForChart),
    pendingRequests: pendingRequests.map(mapBooking),
    paidPayments,
  };
};

/** Platform-wide database stats, status breakdown, 14-day revenue series & latest payments for Admin. */
const getAdminStats = async () => {
  const seriesStart = lastNDhakaDays(REVENUE_DAYS)[0]!.startUtc;

  const [
    usersCount,
    turfsCount,
    bookingsCount,
    revenueAgg,
    statusGroups,
    recentPaidForChart,
    latestPayments,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.turf.count(),
    prisma.booking.count(),
    prisma.payment.aggregate({
      where: { status: PaymentStatus.PAID },
      _sum: { amount: true },
    }),
    prisma.booking.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.payment.findMany({
      where: { status: PaymentStatus.PAID, paidAt: { gte: seriesStart } },
      select: { amount: true, paidAt: true, createdAt: true },
    }),
    prisma.payment.findMany({
      include: PAYMENT_INCLUDE,
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ]);

  const countsMap = new Map(statusGroups.map((g) => [g.status, g._count._all]));
  const bookingsByStatus = (Object.keys(STATUS_META) as BookingStatus[]).map((status) => ({
    status: STATUS_META[status].label,
    value: countsMap.get(status) ?? 0,
    fill: STATUS_META[status].fill,
  }));

  return {
    summary: {
      users: usersCount,
      turfs: turfsCount,
      bookings: bookingsCount,
      revenue: revenueAgg._sum.amount ?? 0,
    },
    bookingsByStatus,
    revenueSeries: buildRevenueSeries(recentPaidForChart),
    latestPayments,
  };
};

export const statsService = {
  getPlayerStats,
  getOwnerStats,
  getAdminStats,
};
