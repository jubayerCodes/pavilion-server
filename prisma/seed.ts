import "dotenv/config";
import bcrypt from "bcryptjs";
import { BookingStatus, PaymentStatus, PrismaClient, Role, SportType } from "@prisma/client";

const prisma = new PrismaClient();

const IMG = {
  football: "https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=900&q=70",
  stadium: "https://images.unsplash.com/photo-1459865264687-595d652de67e?w=900&q=70",
  cricket: "https://images.unsplash.com/photo-1531415074968-036ba1b575da?w=900&q=70",
  badminton: "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?w=900&q=70",
  futsal: "https://images.unsplash.com/photo-1431324155629-1a6deb1dec8d?w=900&q=70",
  tennis: "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?w=900&q=70",
};

async function main() {
  console.log("Seeding Pavilion database...");
  const passwordHash = await bcrypt.hash("Pavilion123!", 10);

  // 1. Seed users (1 admin, 2 owners, 3 players)
  const admin = await prisma.user.upsert({
    where: { email: "admin@pavilion.com" },
    update: {},
    create: {
      name: "Pavilion Admin",
      email: "admin@pavilion.com",
      passwordHash,
      role: Role.ADMIN,
    },
  });

  const owner1 = await prisma.user.upsert({
    where: { email: "rafiq@pavilion.com" },
    update: {},
    create: {
      name: "Rafiq Ahmed",
      email: "rafiq@pavilion.com",
      passwordHash,
      role: Role.OWNER,
    },
  });

  const owner2 = await prisma.user.upsert({
    where: { email: "nasrin@pavilion.com" },
    update: {},
    create: {
      name: "Nasrin Sultana",
      email: "nasrin@pavilion.com",
      passwordHash,
      role: Role.OWNER,
    },
  });

  const player1 = await prisma.user.upsert({
    where: { email: "tanvir@pavilion.com" },
    update: {},
    create: {
      name: "Tanvir Hasan",
      email: "tanvir@pavilion.com",
      passwordHash,
      role: Role.PLAYER,
    },
  });

  const player2 = await prisma.user.upsert({
    where: { email: "aisha@pavilion.com" },
    update: {},
    create: {
      name: "Aisha Rahman",
      email: "aisha@pavilion.com",
      passwordHash,
      role: Role.PLAYER,
    },
  });

  const player3 = await prisma.user.upsert({
    where: { email: "sabbir@pavilion.com" },
    update: {},
    create: {
      name: "Sabbir Khan",
      email: "sabbir@pavilion.com",
      passwordHash,
      role: Role.PLAYER,
      isBlocked: true,
    },
  });

  // 2. Seed 10 turfs across 5 cities (idempotent via count check)
  const existingTurfs = await prisma.turf.count();
  let seededTurfs = await prisma.turf.findMany({ orderBy: { createdAt: "asc" } });

  if (existingTurfs === 0) {
    const turfData = [
      { ownerId: owner1.id, name: "Green Valley Arena", description: "Full-size artificial grass pitch in Dhanmondi with professional floodlights, clean washrooms, and dedicated parking.", city: "Dhaka", address: "Road 27, Dhanmondi, Dhaka", sportType: SportType.Football, surface: "Artificial grass", pricePerHour: 1500, openHour: 6, closeHour: 23, amenities: ["Floodlights", "Parking", "Washroom", "Drinking water"], imageUrl: IMG.football, images: [IMG.football, IMG.stadium, IMG.futsal], isActive: true },
      { ownerId: owner1.id, name: "Banani Futsal Hub", description: "Fast-paced indoor futsal court with a shock-absorbing surface and air conditioning for 5-a-side matches.", city: "Dhaka", address: "Block C, Banani, Dhaka", sportType: SportType.Futsal, surface: "Indoor mat", pricePerHour: 2200, openHour: 8, closeHour: 24, amenities: ["Changing room", "Washroom", "Cafeteria", "Wi-Fi"], imageUrl: IMG.futsal, images: [IMG.futsal, IMG.football, IMG.stadium], isActive: true },
      { ownerId: owner2.id, name: "Port City Sports Ground", description: "Open-air cricket arena near Agrabad with a large outfield and smooth synthetic wicket.", city: "Chattogram", address: "Agrabad C/A, Chattogram", sportType: SportType.Cricket, surface: "Natural grass", pricePerHour: 1800, openHour: 6, closeHour: 21, amenities: ["Parking", "Washroom", "Drinking water", "First aid"], imageUrl: IMG.cricket, images: [IMG.cricket, IMG.stadium, IMG.football], isActive: true },
      { ownerId: owner2.id, name: "Smash Badminton Court", description: "Two wooden-floor badminton courts with glare-free lighting and spectator seating.", city: "Chattogram", address: "GEC Circle, Chattogram", sportType: SportType.Badminton, surface: "Wooden floor", pricePerHour: 700, openHour: 7, closeHour: 23, amenities: ["Floodlights", "Washroom", "Drinking water"], imageUrl: IMG.badminton, images: [IMG.badminton, IMG.tennis], isActive: true },
      { ownerId: owner1.id, name: "Surma Turf", description: "Lively neighbourhood football turf in Zindabazar with evening matches and a cafeteria.", city: "Sylhet", address: "Zindabazar, Sylhet", sportType: SportType.Football, surface: "Artificial grass", pricePerHour: 1200, openHour: 6, closeHour: 23, amenities: ["Floodlights", "Cafeteria", "Parking"], imageUrl: IMG.stadium, images: [IMG.stadium, IMG.football, IMG.futsal], isActive: true },
      { ownerId: owner2.id, name: "Padma Tennis Club", description: "Two hard courts with night lighting and changing rooms.", city: "Rajshahi", address: "Shaheb Bazar, Rajshahi", sportType: SportType.Tennis, surface: "Hard court", pricePerHour: 1000, openHour: 6, closeHour: 22, amenities: ["Floodlights", "Changing room", "Washroom"], imageUrl: IMG.tennis, images: [IMG.tennis, IMG.badminton], isActive: true },
      { ownerId: owner1.id, name: "Uttara Kick Zone", description: "Compact 7-a-side pitch with LED lights, ideal for after-office games.", city: "Dhaka", address: "Sector 7, Uttara, Dhaka", sportType: SportType.Football, surface: "Artificial grass", pricePerHour: 1700, openHour: 14, closeHour: 24, amenities: ["Floodlights", "Parking", "Washroom", "Wi-Fi"], imageUrl: IMG.football, images: [IMG.football, IMG.stadium], isActive: true },
      { ownerId: owner2.id, name: "Khulna Cricket Nets", description: "Practice nets and mini ground for T10 matches with first aid on site.", city: "Khulna", address: "Sonadanga, Khulna", sportType: SportType.Cricket, surface: "Synthetic turf", pricePerHour: 900, openHour: 7, closeHour: 20, amenities: ["Drinking water", "First aid"], imageUrl: IMG.cricket, images: [IMG.cricket, IMG.stadium], isActive: true },
      { ownerId: owner1.id, name: "Gulshan Futsal Box", description: "Premium glass-walled futsal box with high-output lighting and lounge.", city: "Dhaka", address: "Gulshan 2, Dhaka", sportType: SportType.Futsal, surface: "Indoor mat", pricePerHour: 2500, openHour: 9, closeHour: 24, amenities: ["Changing room", "Washroom", "Cafeteria", "Floodlights"], imageUrl: IMG.futsal, images: [IMG.futsal, IMG.football], isActive: true },
      { ownerId: owner2.id, name: "Hill View Courts", description: "Quiet double badminton halls with strong ventilation and LED lighting.", city: "Sylhet", address: "Upashahar, Sylhet", sportType: SportType.Badminton, surface: "Wooden floor", pricePerHour: 600, openHour: 7, closeHour: 22, amenities: ["Floodlights", "Washroom"], imageUrl: IMG.badminton, images: [IMG.badminton, IMG.tennis], isActive: true },
    ];

    for (const data of turfData) {
      await prisma.turf.create({ data });
    }
    seededTurfs = await prisma.turf.findMany({ orderBy: { createdAt: "asc" } });
  } else {
    // Backfill gallery images on existing seeded turfs if empty
    for (const t of seededTurfs) {
      if (t.images.length === 0) {
        await prisma.turf.update({
          where: { id: t.id },
          data: { images: [t.imageUrl, IMG.stadium] },
        });
      }
    }
  }

  // 3. Seed realistic bookings + payments across all statuses (idempotent via count check)
  const existingBookings = await prisma.booking.count();
  if (existingBookings === 0 && seededTurfs.length >= 6) {
    const holdExp = new Date(Date.now() + 10 * 60 * 1000);
    const sampleBookings = [
      { turf: seededTurfs[0], player: player1, date: "2026-12-26", startHour: 18, hours: 2, status: BookingStatus.APPROVED, payStatus: PaymentStatus.PAID, method: "bKash" },
      { turf: seededTurfs[1], player: player1, date: "2026-12-27", startHour: 20, hours: 1, status: BookingStatus.PAID, payStatus: PaymentStatus.PAID, method: "Visa" },
      { turf: seededTurfs[4], player: player1, date: "2026-12-28", startHour: 17, hours: 3, status: BookingStatus.PENDING, payStatus: PaymentStatus.PENDING, method: null },
      { turf: seededTurfs[0], player: player1, date: "2026-12-15", startHour: 19, hours: 2, status: BookingStatus.COMPLETED, payStatus: PaymentStatus.PAID, method: "Nagad" },
      { turf: seededTurfs[2], player: player2, date: "2026-12-26", startHour: 8, hours: 2, status: BookingStatus.PAID, payStatus: PaymentStatus.PAID, method: "bKash" },
      { turf: seededTurfs[3], player: player2, date: "2026-12-18", startHour: 18, hours: 2, status: BookingStatus.COMPLETED, payStatus: PaymentStatus.PAID, method: "Card" },
      { turf: seededTurfs[1], player: player2, date: "2026-12-20", startHour: 19, hours: 1, status: BookingStatus.CANCELLED, payStatus: PaymentStatus.REFUNDED, method: "bKash" },
      { turf: seededTurfs[5], player: player2, date: "2026-12-21", startHour: 17, hours: 1, status: BookingStatus.CANCELLED, payStatus: PaymentStatus.REFUND_FAILED, method: "Nagad" },
    ];

    let idx = 1001;
    for (const item of sampleBookings) {
      const totalPrice = item.turf.pricePerHour * item.hours;
      const startsAt = new Date(`${item.date}T${String(item.startHour).padStart(2, "0")}:00:00+06:00`);
      const endsAt = new Date(startsAt.getTime() + item.hours * 60 * 60 * 1000);
      const booking = await prisma.booking.create({
        data: {
          turfId: item.turf.id,
          playerId: item.player.id,
          startsAt,
          endsAt,
          hours: item.hours,
          totalPrice,
          status: item.status,
          holdExpiresAt: holdExp,
        },
      });

      await prisma.payment.create({
        data: {
          bookingId: booking.id,
          userId: item.player.id,
          tranId: `PAV-SEED-${idx++}`,
          amount: totalPrice,
          currency: "BDT",
          method: item.method,
          status: item.payStatus,
          paidAt: item.payStatus !== PaymentStatus.PENDING ? new Date() : null,
          refundedAt: item.payStatus === PaymentStatus.REFUNDED ? new Date() : null,
          refundReason:
            item.payStatus === PaymentStatus.REFUNDED || item.payStatus === PaymentStatus.REFUND_FAILED
              ? "Declined by owner"
              : null,
        },
      });
    }
  }

  console.log(`Seed complete! Admin: ${admin.email} | Turfs: ${seededTurfs.length} | Blocked demo user: ${player3.email}`);
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
