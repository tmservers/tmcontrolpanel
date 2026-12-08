-- AlterTable
ALTER TABLE `cloud_servers` ADD COLUMN `stoppedOnPurposeAt` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `cloud_power_schedules` (
    `cloudServerId` VARCHAR(191) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `timezone` VARCHAR(64) NOT NULL DEFAULT 'UTC',
    `windows` JSON NOT NULL,
    `idleStopMinutes` INTEGER NOT NULL DEFAULT 0,
    `scheduleState` VARCHAR(8) NULL,
    `lastActiveAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`cloudServerId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `cloud_power_schedules` ADD CONSTRAINT `cloud_power_schedules_cloudServerId_fkey` FOREIGN KEY (`cloudServerId`) REFERENCES `cloud_servers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
