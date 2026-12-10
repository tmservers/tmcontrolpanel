-- AlterTable
ALTER TABLE `match_events` ADD COLUMN `allowFallback` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `checkedAt` DATETIME(3) NULL,
    ADD COLUMN `leaseToken` VARCHAR(36) NULL,
    ADD COLUMN `outageNoticeAt` DATETIME(3) NULL,
    ADD COLUMN `replacements` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `unreachableSince` DATETIME(3) NULL,
    ADD COLUMN `warnedAt` DATETIME(3) NULL;
