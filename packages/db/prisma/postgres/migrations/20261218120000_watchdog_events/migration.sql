-- CreateTable
CREATE TABLE "watchdog_events" (
    "id" TEXT NOT NULL,
    "serverId" TEXT NOT NULL,
    "type" VARCHAR(32) NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "watchdog_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "watchdog_events_serverId_createdAt_idx" ON "watchdog_events"("serverId", "createdAt");

-- AddForeignKey
ALTER TABLE "watchdog_events" ADD CONSTRAINT "watchdog_events_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
