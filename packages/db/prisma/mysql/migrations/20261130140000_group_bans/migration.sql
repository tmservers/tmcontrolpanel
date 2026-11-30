-- CreateTable
CREATE TABLE `group_bans` (
    `id` VARCHAR(191) NOT NULL,
    `groupId` VARCHAR(191) NOT NULL,
    `login` VARCHAR(191) NOT NULL,
    `nickName` VARCHAR(191) NOT NULL DEFAULT '',
    `reason` VARCHAR(255) NOT NULL DEFAULT '',
    `expiresAt` DATETIME(3) NULL,
    `bannedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `group_bans_login_idx`(`login`),
    UNIQUE INDEX `group_bans_groupId_login_key`(`groupId`, `login`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `group_bans` ADD CONSTRAINT `group_bans_groupId_fkey` FOREIGN KEY (`groupId`) REFERENCES `groups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `group_bans` ADD CONSTRAINT `group_bans_bannedById_fkey` FOREIGN KEY (`bannedById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
