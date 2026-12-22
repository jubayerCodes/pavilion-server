-- Convert Booking startsAt/endsAt to PostgreSQL TIMESTAMPTZ(3) and drop redundant bookingDate (decision U25).
-- Uses native tstzrange("startsAt", "endsAt") WITH && for overlap-free multi-hour bookings.

ALTER TABLE "Booking"
  DROP CONSTRAINT IF EXISTS "no_overlapping_active_bookings",
  DROP CONSTRAINT IF EXISTS "booking_hours_range",
  DROP CONSTRAINT IF EXISTS "booking_time_format";

DROP INDEX IF EXISTS "Booking_turfId_bookingDate_idx";

ALTER TABLE "Booking"
  ADD COLUMN "startsAtTz" TIMESTAMPTZ(3),
  ADD COLUMN "endsAtTz" TIMESTAMPTZ(3);

UPDATE "Booking"
SET
  "startsAtTz" = (("bookingDate"::text || ' ' || "startsAt" || ':00+06')::timestamptz),
  "endsAtTz" = (("bookingDate"::text || ' ' || "startsAt" || ':00+06')::timestamptz) + make_interval(hours => "hours");

ALTER TABLE "Booking"
  DROP COLUMN "bookingDate",
  DROP COLUMN "startsAt",
  DROP COLUMN "endsAt";

ALTER TABLE "Booking"
  RENAME COLUMN "startsAtTz" TO "startsAt";

ALTER TABLE "Booking"
  RENAME COLUMN "endsAtTz" TO "endsAt";

ALTER TABLE "Booking"
  ALTER COLUMN "startsAt" SET NOT NULL,
  ALTER COLUMN "endsAt" SET NOT NULL;

CREATE INDEX "Booking_turfId_startsAt_idx" ON "Booking"("turfId", "startsAt");

ALTER TABLE "Booking"
  ADD CONSTRAINT "booking_hours_range"
    CHECK (
      "hours" BETWEEN 1 AND 3
      AND "endsAt" = "startsAt" + make_interval(hours => "hours")
    ),
  ADD CONSTRAINT "no_overlapping_active_bookings"
    EXCLUDE USING gist (
      "turfId" WITH =,
      tstzrange("startsAt", "endsAt") WITH &&
    ) WHERE ("status" <> 'CANCELLED');
