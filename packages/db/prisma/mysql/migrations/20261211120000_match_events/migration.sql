-- CreateTable
CREATE TABLE `match_server_logins` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `login` VARCHAR(100) NOT NULL,
    `password` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `match_server_logins_projectId_login_key`(`projectId`, `login`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `match_setups` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `sourceName` VARCHAR(191) NOT NULL,
    `data` JSON NOT NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `match_setups_projectId_idx`(`projectId`),
    INDEX `match_setups_createdById_idx`(`createdById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `match_setup_files` (
    `id` VARCHAR(191) NOT NULL,
    `setupId` VARCHAR(191) NOT NULL,
    `path` VARCHAR(1000) NOT NULL,
    `size` INTEGER NOT NULL,
    `data` LONGBLOB NOT NULL,

    INDEX `match_setup_files_setupId_idx`(`setupId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `match_events` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `setupId` VARCHAR(191) NULL,
    `loginId` VARCHAR(191) NULL,
    `groupId` VARCHAR(191) NULL,
    `serverType` VARCHAR(64) NOT NULL,
    `location` VARCHAR(64) NOT NULL,
    `joinPassword` TEXT NULL,
    `includePlugins` BOOLEAN NOT NULL DEFAULT false,
    `startsAt` DATETIME(3) NOT NULL,
    `endsAt` DATETIME(3) NOT NULL,
    `leadMinutes` INTEGER NOT NULL DEFAULT 20,
    `idleMinutes` INTEGER NOT NULL DEFAULT 15,
    `maxOvertimeMinutes` INTEGER NOT NULL DEFAULT 180,
    `status` VARCHAR(16) NOT NULL DEFAULT 'scheduled',
    `endRequested` BOOLEAN NOT NULL DEFAULT false,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `note` TEXT NULL,
    `leaseUntil` DATETIME(3) NULL,
    `machineName` VARCHAR(64) NULL,
    `cloudServerId` VARCHAR(191) NULL,
    `panelServerId` VARCHAR(191) NULL,
    `machineCreatedAt` DATETIME(3) NULL,
    `readyAt` DATETIME(3) NULL,
    `lastActiveAt` DATETIME(3) NULL,
    `finishedAt` DATETIME(3) NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `match_events_projectId_startsAt_idx`(`projectId`, `startsAt`),
    INDEX `match_events_status_idx`(`status`),
    INDEX `match_events_setupId_idx`(`setupId`),
    INDEX `match_events_loginId_idx`(`loginId`),
    INDEX `match_events_createdById_idx`(`createdById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `match_server_logins` ADD CONSTRAINT `match_server_logins_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `hetzner_projects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `match_setups` ADD CONSTRAINT `match_setups_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `hetzner_projects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `match_setups` ADD CONSTRAINT `match_setups_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `match_setup_files` ADD CONSTRAINT `match_setup_files_setupId_fkey` FOREIGN KEY (`setupId`) REFERENCES `match_setups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `match_events` ADD CONSTRAINT `match_events_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `hetzner_projects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `match_events` ADD CONSTRAINT `match_events_setupId_fkey` FOREIGN KEY (`setupId`) REFERENCES `match_setups`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `match_events` ADD CONSTRAINT `match_events_loginId_fkey` FOREIGN KEY (`loginId`) REFERENCES `match_server_logins`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `match_events` ADD CONSTRAINT `match_events_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

