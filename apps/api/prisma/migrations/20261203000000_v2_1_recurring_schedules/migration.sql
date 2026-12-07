-- CreateEnum
CREATE TYPE "ScheduleType" AS ENUM ('ONCE', 'WEEKLY');

-- DropIndex
DROP INDEX "schedule_is_active_start_at_end_at_idx";

-- AlterTable
ALTER TABLE "schedule"
ADD COLUMN "schedule_type" "ScheduleType" NOT NULL DEFAULT 'ONCE',
ALTER COLUMN "start_at" DROP NOT NULL,
ADD COLUMN "days_of_week" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN "daily_start_time" VARCHAR(5),
ADD COLUMN "daily_end_time" VARCHAR(5),
ADD COLUMN "valid_from" DATE,
ADD COLUMN "valid_until" DATE;

-- CreateIndex
CREATE INDEX "schedule_is_active_schedule_type_start_at_end_at_idx" ON "schedule"("is_active", "schedule_type", "start_at", "end_at");
