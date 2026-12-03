-- CreateTable
CREATE TABLE `server_watchdogs` (
    `serverId` VARCHAR(191) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `action` VARCHAR(16) NOT NULL DEFAULT 'notify',
    `pingTimeoutSec` INTEGER NOT NULL DEFAULT 10,
    `pingFailures` INTEGER NOT NULL DEFAULT 3,
    `offlineSec` INTEGER NOT NULL DEFAULT 180,
    `callbackSilenceSec` INTEGER NOT NULL DEFAULT 0,
    `playerStallSec` INTEGER NOT NULL DEFAULT 900,
    `maxAttempts` INTEGER NOT NULL DEFAULT 3,
    `backoffSec` INTEGER NOT NULL DEFAULT 120,
    `hetznerProjectId` VARCHAR(191) NULL,
    `hetznerServerId` INTEGER NULL,
    `tmServerNumber` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`serverId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `server_watchdogs` ADD CONSTRAINT `server_watchdogs_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `servers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
