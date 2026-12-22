-- Rename integer startHour/endHour to readable "HH:00" time strings startsAt/endsAt (decision U25)
-- while keeping the exact same PostgreSQL GIST range-overlap exclusion constraint.

ALTER TABLE "Booking"
  DROP CONSTRAINT IF EXISTS "no_overlapping_active_bookings",
  DROP CONSTRAINT IF EXISTS "booking_hours_range";

ALTER TABLE "Booking"
  ADD COLUMN "startsAt" TEXT,
  ADD COLUMN "endsAt" TEXT;

UPDATE "Booking"
SET
  "startsAt" = LPAD("startHour"::text, 2, '0') || ':00',
  "endsAt" = LPAD("endHour"::text, 2, '0') || ':00';

ALTER TABLE "Booking"
  ALTER COLUMN "startsAt" SET NOT NULL,
  ALTER COLUMN "endsAt" SET NOT NULL,
  DROP COLUMN "startHour",
  DROP COLUMN "endHour";

ALTER TABLE "Booking"
  ADD CONSTRAINT "booking_time_format"
    CHECK ("startsAt" ~ '^([01][0-9]|2[0-3]):00$' AND "endsAt" ~ '^([01][0-9]|2[0-4]):00$'),
  ADD CONSTRAINT "booking_hours_range"
    CHECK (
      "hours" BETWEEN 1 AND 3
      AND split_part("endsAt", ':', 1)::int = split_part("startsAt", ':', 1)::int + "hours"
    ),
  ADD CONSTRAINT "no_overlapping_active_bookings"
    EXCLUDE USING gist (
      "turfId" WITH =,
      "bookingDate" WITH =,
      int4range(split_part("startsAt", ':', 1)::int, split_part("endsAt", ':', 1)::int) WITH &&
    ) WHERE ("status" <> 'CANCELLED');
