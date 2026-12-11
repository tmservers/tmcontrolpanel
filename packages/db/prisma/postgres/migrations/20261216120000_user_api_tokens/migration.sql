-- AlterTable
ALTER TABLE "api_keys" ADD COLUMN     "userId" TEXT,
ADD COLUMN     "clientId" VARCHAR(64),
ADD COLUMN     "restrictServerIds" JSONB,
ADD COLUMN     "restrictGroupIds" JSONB,
ADD COLUMN     "restrictProjectIds" JSONB,
ADD COLUMN     "grantId" VARCHAR(64),
ADD COLUMN     "label" VARCHAR(191);

-- CreateIndex
CREATE INDEX "api_keys_userId_idx" ON "api_keys"("userId");

-- CreateIndex
CREATE INDEX "api_keys_grantId_idx" ON "api_keys"("grantId");

-- AddForeignKey
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
