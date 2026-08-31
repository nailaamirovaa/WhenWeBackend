-- AlterTable
ALTER TABLE "notification_preferences" ADD COLUMN     "attendance_check" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "rsvps" ADD COLUMN     "attended" BOOLEAN;
