-- AlterTable
ALTER TABLE "cloud_servers" ADD COLUMN "stoppedOnPurposeAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "cloud_power_schedules" (
    "cloudServerId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
    "windows" JSONB NOT NULL,
    "idleStopMinutes" INTEGER NOT NULL DEFAULT 0,
    "scheduleState" VARCHAR(8),
    "lastActiveAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cloud_power_schedules_pkey" PRIMARY KEY ("cloudServerId")
);

-- AddForeignKey
ALTER TABLE "cloud_power_schedules" ADD CONSTRAINT "cloud_power_schedules_cloudServerId_fkey" FOREIGN KEY ("cloudServerId") REFERENCES "cloud_servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
