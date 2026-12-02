-- CreateTable
CREATE TABLE `server_snapshots` (
    `id` VARCHAR(191) NOT NULL,
    `serverId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `trigger` VARCHAR(16) NOT NULL DEFAULT 'manual',
    `reason` VARCHAR(100) NULL,
    `data` JSON NOT NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `deletedAt` DATETIME(3) NULL,

    INDEX `server_snapshots_serverId_createdAt_idx`(`serverId`, `createdAt`),
    INDEX `server_snapshots_createdById_idx`(`createdById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `server_snapshots` ADD CONSTRAINT `server_snapshots_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `servers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `server_snapshots` ADD CONSTRAINT `server_snapshots_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

