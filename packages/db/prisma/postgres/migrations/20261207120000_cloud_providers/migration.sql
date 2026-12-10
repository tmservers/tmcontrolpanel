-- AlterTable
ALTER TABLE "hetzner_projects" ADD COLUMN "provider" VARCHAR(32) NOT NULL DEFAULT 'hetzner', ADD COLUMN "region" VARCHAR(32);

-- CreateTable
CREATE TABLE "cloud_servers" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "externalId" VARCHAR(128) NOT NULL,
    "publicKey" TEXT,
    "privateKey" BYTEA,
    "hostKeyFingerprint" TEXT,
    "keyPairName" VARCHAR(255),
    "staticIpName" VARCHAR(255),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "cloud_servers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cloud_servers_projectId_externalId_key" ON "cloud_servers"("projectId", "externalId");
CREATE INDEX "cloud_servers_deletedAt_idx" ON "cloud_servers"("deletedAt");
CREATE INDEX "cloud_servers_projectId_idx" ON "cloud_servers"("projectId");

-- AlterTable
ALTER TABLE "server_watchdogs" ADD COLUMN "cloudServerId" VARCHAR(128);

-- AddForeignKey
ALTER TABLE "cloud_servers" ADD CONSTRAINT "cloud_servers_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "hetzner_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
