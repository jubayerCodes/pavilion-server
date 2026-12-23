import { BookingStatus, Prisma, Role, type Turf } from "@prisma/client";
import { prisma } from "../../config/prisma";
import type { AuthenticatedUser } from "../../types/express";
import { AppError } from "../../utils/AppError";
import { dhakaDayBounds, dhakaHourToDate, LEAD_TIME_MINUTES, todayInDhaka } from "../../utils/time";
import { AMENITIES, CITIES, SPORT_TYPES, type CreateTurfInput, type ListTurfsQuery, type UpdateTurfInput } from "./turf.validation";

const TURF_INCLUDE = {
  owner: { select: { id: true, name: true } },
} as const;

type TurfWithOwner = Turf & { owner: { id: string; name: string } };

const toTurfDto = (turf: TurfWithOwner) => ({
  id: turf.id,
  ownerId: turf.ownerId,
  ownerName: turf.owner.name,
  name: turf.name,
  description: turf.description,
  city: turf.city,
  address: turf.address,
  sportType: turf.sportType,
  surface: turf.surface,
  pricePerHour: turf.pricePerHour,
  openHour: turf.openHour,
  closeHour: turf.closeHour,
  amenities: turf.amenities,
  imageUrl: turf.imageUrl,
  images: turf.images.length > 0 ? turf.images : [turf.imageUrl],
  isActive: turf.isActive,
  createdAt: turf.createdAt,
});

const buildOrderBy = (sort: ListTurfsQuery["sort"]): Prisma.TurfOrderByWithRelationInput => {
  if (sort === "price_asc") return { pricePerHour: "asc" };
  if (sort === "price_desc") return { pricePerHour: "desc" };
  if (sort === "name") return { name: "asc" };
  return { createdAt: "desc" };
};

const normalizeImages = (featuredUrl: string, gallery: string[]): string[] => {
  const unique = Array.from(new Set([featuredUrl, ...gallery.filter(Boolean)]));
  return unique.slice(0, 6);
};

const assertOwnerOrAdmin = (turf: { ownerId: string }, actor: AuthenticatedUser) => {
  if (actor.role !== Role.ADMIN && turf.ownerId !== actor.id) {
    throw new AppError(403, "You can only manage your own turfs.");
  }
};

const queryTurfs = async (query: ListTurfsQuery, onlyActive: boolean) => {
  const where: Prisma.TurfWhereInput = {};

  if (onlyActive) where.isActive = true;
  if (query.city) where.city = query.city;
  if (query.sport) where.sportType = query.sport;

  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: "insensitive" } },
      { address: { contains: query.search, mode: "insensitive" } },
      { city: { contains: query.search, mode: "insensitive" } },
    ];
  }

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    where.pricePerHour = {
      ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
      ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
    };
  }

  const skip = (query.page - 1) * query.limit;
  const [rows, total] = await Promise.all([
    prisma.turf.findMany({
      where,
      include: TURF_INCLUDE,
      orderBy: buildOrderBy(query.sort),
      skip,
      take: query.limit,
    }),
    prisma.turf.count({ where }),
  ]);

  return {
    data: rows.map(toTurfDto),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
};

const getTurfMeta = async () => {
  const activeCityRows = await prisma.turf.findMany({
    where: { isActive: true },
    distinct: ["city"],
    select: { city: true },
    orderBy: { city: "asc" },
  });

  return {
    cities: [...CITIES],
    activeCities: activeCityRows.map((row) => row.city),
    sports: [...SPORT_TYPES],
    amenities: [...AMENITIES],
  };
};

const listPublicTurfs = async (query: ListTurfsQuery) => queryTurfs(query, true);

const listAllTurfsForAdmin = async (query: ListTurfsQuery) => queryTurfs(query, false);

const listMyTurfs = async (ownerId: string) => {
  const rows = await prisma.turf.findMany({
    where: { ownerId },
    include: TURF_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toTurfDto);
};

const getTurfById = async (id: string) => {
  const turf = await prisma.turf.findUnique({ where: { id }, include: TURF_INCLUDE });
  if (!turf) throw new AppError(404, "Turf not found.");
  return toTurfDto(turf);
};

const getTurfSlots = async (turfId: string, dateStr?: string) => {
  const turf = await prisma.turf.findUnique({
    where: { id: turfId },
    select: { id: true, openHour: true, closeHour: true, isActive: true },
  });
  if (!turf) throw new AppError(404, "Turf not found.");

  const date = dateStr || todayInDhaka();
  const { start: dayStart, end: dayEnd } = dhakaDayBounds(date);
  const now = new Date();
  const leadCutoff = new Date(now.getTime() + LEAD_TIME_MINUTES * 60 * 1000);

  // Fetch non-cancelled bookings overlapping this Asia/Dhaka day
  const bookings = await prisma.booking.findMany({
    where: {
      turfId,
      status: { not: BookingStatus.CANCELLED },
      startsAt: { lt: dayEnd },
      endsAt: { gt: dayStart },
    },
    select: { startsAt: true, endsAt: true, status: true, holdExpiresAt: true },
  });

  const slots: { hour: number; state: "available" | "booked" | "held" | "past" | "closed" }[] = [];

  for (let hour = turf.openHour; hour < turf.closeHour; hour++) {
    const slotStart = dhakaHourToDate(date, hour);
    const slotEnd = dhakaHourToDate(date, hour + 1);

    let state: "available" | "booked" | "held" | "past" | "closed" = "available";

    if (slotStart <= now) {
      state = "past";
    } else if (slotStart < leadCutoff) {
      state = "closed";
    } else {
      const overlapping = bookings.find((b) => {
        const overlaps = b.startsAt < slotEnd && b.endsAt > slotStart;
        if (!overlaps) return false;
        // Lazy hold expiry (PRD D11): expired PENDING holds are treated as free
        if (b.status === BookingStatus.PENDING && b.holdExpiresAt <= now) return false;
        return true;
      });

      if (overlapping) {
        state = overlapping.status === BookingStatus.PENDING ? "held" : "booked";
      }
    }

    slots.push({ hour, state });
  }

  return { turfId, date, slots };
};

const createTurf = async (ownerId: string, input: CreateTurfInput) => {
  const images = normalizeImages(input.imageUrl, input.images);
  const turf = await prisma.turf.create({
    data: {
      ownerId,
      name: input.name,
      description: input.description,
      city: input.city,
      address: input.address,
      sportType: input.sportType,
      surface: input.surface,
      pricePerHour: input.pricePerHour,
      openHour: input.openHour,
      closeHour: input.closeHour,
      amenities: input.amenities,
      imageUrl: input.imageUrl,
      images,
      isActive: input.isActive,
    },
    include: TURF_INCLUDE,
  });

  return toTurfDto(turf);
};

const updateTurf = async (id: string, actor: AuthenticatedUser, input: UpdateTurfInput) => {
  const existing = await prisma.turf.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, "Turf not found.");
  assertOwnerOrAdmin(existing, actor);

  const nextOpen = input.openHour ?? existing.openHour;
  const nextClose = input.closeHour ?? existing.closeHour;
  if (nextClose <= nextOpen) {
    throw new AppError(400, "Closing hour must be after opening hour.", [
      { field: "closeHour", message: "Closing hour must be after opening hour." },
    ]);
  }

  const nextFeatured = input.imageUrl ?? existing.imageUrl;
  const nextImages =
    input.images !== undefined || input.imageUrl !== undefined
      ? normalizeImages(nextFeatured, input.images ?? existing.images)
      : undefined;

  const updated = await prisma.turf.update({
    where: { id },
    data: {
      ...input,
      ...(nextImages ? { images: nextImages } : {}),
    },
    include: TURF_INCLUDE,
  });

  return toTurfDto(updated);
};

const deleteTurf = async (id: string, actor: AuthenticatedUser) => {
  const existing = await prisma.turf.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, "Turf not found.");
  assertOwnerOrAdmin(existing, actor);

  // PRD F2: Block deletion if active PAID/APPROVED bookings exist
  const activeCount = await prisma.booking.count({
    where: {
      turfId: id,
      status: { in: [BookingStatus.PAID, BookingStatus.APPROVED] },
    },
  });

  if (activeCount > 0) {
    throw new AppError(409, "This turf has active bookings. Deactivate it instead.");
  }

  await prisma.turf.delete({ where: { id } });
  return { id };
};

export const turfService = {
  getTurfMeta,
  listPublicTurfs,
  listAllTurfsForAdmin,
  listMyTurfs,
  getTurfById,
  getTurfSlots,
  createTurf,
  updateTurf,
  deleteTurf,
};
