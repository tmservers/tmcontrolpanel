-- CreateTable
CREATE TABLE "server_watchdogs" (
    "serverId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "action" VARCHAR(16) NOT NULL DEFAULT 'notify',
    "pingTimeoutSec" INTEGER NOT NULL DEFAULT 10,
    "pingFailures" INTEGER NOT NULL DEFAULT 3,
    "offlineSec" INTEGER NOT NULL DEFAULT 180,
    "callbackSilenceSec" INTEGER NOT NULL DEFAULT 0,
    "playerStallSec" INTEGER NOT NULL DEFAULT 900,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "backoffSec" INTEGER NOT NULL DEFAULT 120,
    "hetznerProjectId" TEXT,
    "hetznerServerId" INTEGER,
    "tmServerNumber" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "server_watchdogs_pkey" PRIMARY KEY ("serverId")
);

-- AddForeignKey
ALTER TABLE "server_watchdogs" ADD CONSTRAINT "server_watchdogs_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
