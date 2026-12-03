-- CreateTable
CREATE TABLE "server_snapshots" (
    "id" TEXT NOT NULL,
    "serverId" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "trigger" VARCHAR(16) NOT NULL DEFAULT 'manual',
    "reason" VARCHAR(100),
    "data" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "server_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "server_snapshots_serverId_createdAt_idx" ON "server_snapshots"("serverId", "createdAt");

-- CreateIndex
CREATE INDEX "server_snapshots_createdById_idx" ON "server_snapshots"("createdById");

-- AddForeignKey
ALTER TABLE "server_snapshots" ADD CONSTRAINT "server_snapshots_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "server_snapshots" ADD CONSTRAINT "server_snapshots_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

