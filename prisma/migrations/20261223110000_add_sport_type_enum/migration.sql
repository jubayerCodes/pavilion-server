-- CreateEnum
CREATE TYPE "SportType" AS ENUM ('Football', 'Cricket', 'Futsal', 'Badminton', 'Tennis');

-- AlterTable: convert existing sportType text values in-place without losing rows
ALTER TABLE "Turf"
  ALTER COLUMN "sportType" TYPE "SportType"
  USING ("sportType"::"SportType");
