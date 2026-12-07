-- AlterTable
ALTER TABLE `hetzner_projects` ADD COLUMN `provider` VARCHAR(32) NOT NULL DEFAULT 'hetzner', ADD COLUMN `region` VARCHAR(32) NULL;

-- CreateTable
CREATE TABLE `cloud_servers` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `provider` VARCHAR(32) NOT NULL,
    `externalId` VARCHAR(128) NOT NULL,
    `publicKey` LONGTEXT NULL,
    `privateKey` LONGBLOB NULL,
    `hostKeyFingerprint` VARCHAR(191) NULL,
    `keyPairName` VARCHAR(255) NULL,
    `staticIpName` VARCHAR(255) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `cloud_servers_projectId_externalId_key`(`projectId`, `externalId`),
    INDEX `cloud_servers_deletedAt_idx`(`deletedAt`),
    INDEX `cloud_servers_projectId_idx`(`projectId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable
ALTER TABLE `server_watchdogs` ADD COLUMN `cloudServerId` VARCHAR(128) NULL;

-- AddForeignKey
ALTER TABLE `cloud_servers` ADD CONSTRAINT `cloud_servers_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `hetzner_projects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
