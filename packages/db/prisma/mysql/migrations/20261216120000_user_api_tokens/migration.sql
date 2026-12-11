-- AlterTable
ALTER TABLE `api_keys` ADD COLUMN `userId` VARCHAR(191) NULL,
    ADD COLUMN `clientId` VARCHAR(64) NULL,
    ADD COLUMN `restrictServerIds` JSON NULL,
    ADD COLUMN `restrictGroupIds` JSON NULL,
    ADD COLUMN `restrictProjectIds` JSON NULL,
    ADD COLUMN `grantId` VARCHAR(64) NULL,
    ADD COLUMN `label` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `api_keys_userId_idx` ON `api_keys`(`userId`);

-- CreateIndex
CREATE INDEX `api_keys_grantId_idx` ON `api_keys`(`grantId`);

-- AddForeignKey
ALTER TABLE `api_keys` ADD CONSTRAINT `api_keys_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
