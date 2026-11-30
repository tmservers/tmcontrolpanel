-- AlterTable
ALTER TABLE `servers` ADD COLUMN `chatLogEnabled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `chatLogRetentionDays` INTEGER NOT NULL DEFAULT 30;

-- CreateTable
CREATE TABLE `chat_messages` (
    `id` VARCHAR(191) NOT NULL,
    `serverId` VARCHAR(191) NOT NULL,
    `login` VARCHAR(191) NOT NULL,
    `nickName` VARCHAR(191) NOT NULL,
    `message` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `chat_messages_serverId_createdAt_idx`(`serverId`, `createdAt`),
    INDEX `chat_messages_serverId_login_createdAt_idx`(`serverId`, `login`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `chat_messages` ADD CONSTRAINT `chat_messages_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `servers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
