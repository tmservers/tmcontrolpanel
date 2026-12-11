-- CreateTable
CREATE TABLE `server_status_pages` (
    `serverId` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(64) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `showPlayers` BOOLEAN NOT NULL DEFAULT true,
    `showLeaderboard` BOOLEAN NOT NULL DEFAULT true,
    `showMatches` BOOLEAN NOT NULL DEFAULT true,
    `showRecords` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `server_status_pages_slug_key`(`slug`),
    PRIMARY KEY (`serverId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `server_status_pages` ADD CONSTRAINT `server_status_pages_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `servers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
