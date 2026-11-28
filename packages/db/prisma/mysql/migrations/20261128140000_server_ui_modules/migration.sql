-- CreateTable
CREATE TABLE `server_ui_modules` (
    `serverId` VARCHAR(191) NOT NULL,
    `script` VARCHAR(191) NOT NULL,
    `modules` JSON NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`serverId`, `script`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `server_ui_modules` ADD CONSTRAINT `server_ui_modules_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `servers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

