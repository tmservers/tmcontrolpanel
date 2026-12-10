-- AlterTable
ALTER TABLE "match_events" ADD COLUMN     "allowFallback" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "checkedAt" TIMESTAMP(3),
ADD COLUMN     "leaseToken" VARCHAR(36),
ADD COLUMN     "outageNoticeAt" TIMESTAMP(3),
ADD COLUMN     "replacements" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "unreachableSince" TIMESTAMP(3),
ADD COLUMN     "warnedAt" TIMESTAMP(3);
