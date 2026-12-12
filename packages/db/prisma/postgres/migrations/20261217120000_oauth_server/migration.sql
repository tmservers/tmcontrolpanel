-- CreateTable
CREATE TABLE "oauth_grants" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" VARCHAR(64) NOT NULL,
    "scopes" JSONB NOT NULL DEFAULT '[]',
    "restrictServerIds" JSONB,
    "restrictGroupIds" JSONB,
    "restrictProjectIds" JSONB,
    "label" VARCHAR(191),
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "oauth_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_auth_codes" (
    "id" TEXT NOT NULL,
    "hash" VARCHAR(64) NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" VARCHAR(64) NOT NULL,
    "redirectUri" VARCHAR(512) NOT NULL,
    "scopes" JSONB NOT NULL DEFAULT '[]',
    "restrictServerIds" JSONB,
    "restrictGroupIds" JSONB,
    "restrictProjectIds" JSONB,
    "label" VARCHAR(191),
    "codeChallenge" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "grantId" VARCHAR(64),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_auth_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_refresh_tokens" (
    "id" TEXT NOT NULL,
    "hash" VARCHAR(64) NOT NULL,
    "grantId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "oauth_grants_userId_idx" ON "oauth_grants"("userId");

-- CreateIndex
CREATE INDEX "oauth_grants_clientId_idx" ON "oauth_grants"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_auth_codes_hash_key" ON "oauth_auth_codes"("hash");

-- CreateIndex
CREATE INDEX "oauth_auth_codes_expiresAt_idx" ON "oauth_auth_codes"("expiresAt");

-- CreateIndex
CREATE INDEX "oauth_auth_codes_userId_idx" ON "oauth_auth_codes"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_refresh_tokens_hash_key" ON "oauth_refresh_tokens"("hash");

-- CreateIndex
CREATE INDEX "oauth_refresh_tokens_grantId_idx" ON "oauth_refresh_tokens"("grantId");

-- AddForeignKey
ALTER TABLE "oauth_grants" ADD CONSTRAINT "oauth_grants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_auth_codes" ADD CONSTRAINT "oauth_auth_codes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_refresh_tokens" ADD CONSTRAINT "oauth_refresh_tokens_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "oauth_grants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
