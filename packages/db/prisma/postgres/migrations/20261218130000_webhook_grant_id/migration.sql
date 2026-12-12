-- AlterTable
ALTER TABLE "webhooks" ADD COLUMN     "grantId" VARCHAR(64);

-- CreateIndex
CREATE INDEX "webhooks_grantId_idx" ON "webhooks"("grantId");
