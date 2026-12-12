-- AlterTable
ALTER TABLE `webhooks` ADD COLUMN `grantId` VARCHAR(64) NULL;

-- CreateIndex
CREATE INDEX `webhooks_grantId_idx` ON `webhooks`(`grantId`);
