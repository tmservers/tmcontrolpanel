-- AlterTable
ALTER TABLE "server_controllers" ALTER COLUMN "projectId" DROP NOT NULL,
ALTER COLUMN "cloudServerId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "server_machines" (
    "serverId" TEXT NOT NULL,
    "host" VARCHAR(255) NOT NULL,
    "sshPort" INTEGER NOT NULL,
    "username" VARCHAR(64) NOT NULL,
    "publicKey" TEXT NOT NULL,
    "privateKey" TEXT NOT NULL,
    "hostKeyFingerprint" VARCHAR(64),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "server_machines_pkey" PRIMARY KEY ("serverId")
);

-- AddForeignKey
ALTER TABLE "server_machines" ADD CONSTRAINT "server_machines_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
