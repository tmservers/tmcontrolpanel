-- CreateTable
CREATE TABLE `oauth_grants` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(64) NOT NULL,
    `scopes` JSON NOT NULL,
    `restrictServerIds` JSON NULL,
    `restrictGroupIds` JSON NULL,
    `restrictProjectIds` JSON NULL,
    `label` VARCHAR(191) NULL,
    `lastUsedAt` DATETIME(3) NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `oauth_grants_userId_idx`(`userId`),
    INDEX `oauth_grants_clientId_idx`(`clientId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `oauth_auth_codes` (
    `id` VARCHAR(191) NOT NULL,
    `hash` VARCHAR(64) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(64) NOT NULL,
    `redirectUri` VARCHAR(512) NOT NULL,
    `scopes` JSON NOT NULL,
    `restrictServerIds` JSON NULL,
    `restrictGroupIds` JSON NULL,
    `restrictProjectIds` JSON NULL,
    `label` VARCHAR(191) NULL,
    `codeChallenge` VARCHAR(64) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `usedAt` DATETIME(3) NULL,
    `grantId` VARCHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `oauth_auth_codes_hash_key`(`hash`),
    INDEX `oauth_auth_codes_expiresAt_idx`(`expiresAt`),
    INDEX `oauth_auth_codes_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `oauth_refresh_tokens` (
    `id` VARCHAR(191) NOT NULL,
    `hash` VARCHAR(64) NOT NULL,
    `grantId` VARCHAR(191) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `usedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `oauth_refresh_tokens_hash_key`(`hash`),
    INDEX `oauth_refresh_tokens_grantId_idx`(`grantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `oauth_grants` ADD CONSTRAINT `oauth_grants_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `oauth_auth_codes` ADD CONSTRAINT `oauth_auth_codes_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `oauth_refresh_tokens` ADD CONSTRAINT `oauth_refresh_tokens_grantId_fkey` FOREIGN KEY (`grantId`) REFERENCES `oauth_grants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
