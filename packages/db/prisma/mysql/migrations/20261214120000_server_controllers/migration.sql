-- CreateTable
CREATE TABLE `server_controllers` (
    `serverId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(32) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `cloudServerId` VARCHAR(128) NOT NULL,
    `container` VARCHAR(128) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `server_controllers_projectId_idx`(`projectId`),
    PRIMARY KEY (`serverId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `server_controllers` ADD CONSTRAINT `server_controllers_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `servers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `server_controllers` ADD CONSTRAINT `server_controllers_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `hetzner_projects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

