-- AlterTable
ALTER TABLE `server_controllers` MODIFY `projectId` VARCHAR(191) NULL,
    MODIFY `cloudServerId` VARCHAR(128) NULL;

-- CreateTable
CREATE TABLE `server_machines` (
    `serverId` VARCHAR(191) NOT NULL,
    `host` VARCHAR(255) NOT NULL,
    `sshPort` INTEGER NOT NULL,
    `username` VARCHAR(64) NOT NULL,
    `publicKey` TEXT NOT NULL,
    `privateKey` TEXT NOT NULL,
    `hostKeyFingerprint` VARCHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`serverId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `server_machines` ADD CONSTRAINT `server_machines_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `servers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
