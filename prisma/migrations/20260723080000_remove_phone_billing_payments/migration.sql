-- DropForeignKey
ALTER TABLE "event_charges" DROP CONSTRAINT "event_charges_event_id_fkey";

-- DropForeignKey
ALTER TABLE "event_charges" DROP CONSTRAINT "event_charges_membership_id_fkey";

-- DropForeignKey
ALTER TABLE "event_passes" DROP CONSTRAINT "event_passes_event_id_fkey";

-- DropForeignKey
ALTER TABLE "event_passes" DROP CONSTRAINT "event_passes_user_id_fkey";

-- DropForeignKey
ALTER TABLE "subscriptions" DROP CONSTRAINT "subscriptions_user_id_fkey";

-- DropIndex
DROP INDEX "users_phone_e164_key";

-- AlterTable
ALTER TABLE "events" DROP COLUMN "cost_per_person",
DROP COLUMN "currency";

-- AlterTable
ALTER TABLE "users" DROP COLUMN "phone_e164",
ADD COLUMN     "google_user_id" TEXT;

-- DropTable
DROP TABLE "event_charges";

-- DropTable
DROP TABLE "event_passes";

-- DropTable
DROP TABLE "phone_verifications";

-- DropTable
DROP TABLE "subscriptions";

-- DropEnum
DROP TYPE "SubscriptionStatus";

-- CreateIndex
CREATE UNIQUE INDEX "users_google_user_id_key" ON "users"("google_user_id");

