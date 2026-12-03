-- CreateTable
CREATE TABLE "player_sessions" (
    "id" TEXT NOT NULL,
    "serverId" TEXT NOT NULL,
    "login" TEXT NOT NULL,
    "nickName" TEXT NOT NULL,
    "connectedAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "player_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "player_sessions_serverId_endedAt_idx" ON "player_sessions"("serverId", "endedAt");

-- CreateIndex
CREATE INDEX "player_sessions_login_connectedAt_idx" ON "player_sessions"("login", "connectedAt");

-- AddForeignKey
ALTER TABLE "player_sessions" ADD CONSTRAINT "player_sessions_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

