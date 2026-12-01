-- CreateTable
CREATE TABLE `player_sessions` (
    `id` VARCHAR(191) NOT NULL,
    `serverId` VARCHAR(191) NOT NULL,
    `login` VARCHAR(191) NOT NULL,
    `nickName` VARCHAR(191) NOT NULL,
    `connectedAt` DATETIME(3) NOT NULL,
    `lastSeenAt` DATETIME(3) NOT NULL,
    `endedAt` DATETIME(3) NULL,

    INDEX `player_sessions_serverId_endedAt_idx`(`serverId`, `endedAt`),
    INDEX `player_sessions_login_connectedAt_idx`(`login`, `connectedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `player_sessions` ADD CONSTRAINT `player_sessions_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `servers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

