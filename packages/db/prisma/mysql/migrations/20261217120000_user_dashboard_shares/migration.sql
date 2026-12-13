-- CreateTable
CREATE TABLE `user_dashboard_shares` (
    `id` VARCHAR(191) NOT NULL,
    `dashboardId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NULL,
    `groupId` VARCHAR(191) NULL,
    `canEdit` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `user_dashboard_shares_userId_idx`(`userId`),
    INDEX `user_dashboard_shares_groupId_idx`(`groupId`),
    UNIQUE INDEX `user_dashboard_shares_dashboardId_userId_key`(`dashboardId`, `userId`),
    UNIQUE INDEX `user_dashboard_shares_dashboardId_groupId_key`(`dashboardId`, `groupId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `user_dashboard_shares` ADD CONSTRAINT `user_dashboard_shares_dashboardId_fkey` FOREIGN KEY (`dashboardId`) REFERENCES `user_dashboards`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_dashboard_shares` ADD CONSTRAINT `user_dashboard_shares_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_dashboard_shares` ADD CONSTRAINT `user_dashboard_shares_groupId_fkey` FOREIGN KEY (`groupId`) REFERENCES `groups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

