-- CreateTable
CREATE TABLE "match_server_logins" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "login" VARCHAR(100) NOT NULL,
    "password" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_server_logins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_setups" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "sourceName" VARCHAR(191) NOT NULL,
    "data" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_setups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_setup_files" (
    "id" TEXT NOT NULL,
    "setupId" TEXT NOT NULL,
    "path" VARCHAR(1000) NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "match_setup_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_events" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "setupId" TEXT,
    "loginId" TEXT,
    "groupId" TEXT,
    "serverType" VARCHAR(64) NOT NULL,
    "location" VARCHAR(64) NOT NULL,
    "joinPassword" TEXT,
    "includePlugins" BOOLEAN NOT NULL DEFAULT false,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "leadMinutes" INTEGER NOT NULL DEFAULT 20,
    "idleMinutes" INTEGER NOT NULL DEFAULT 15,
    "maxOvertimeMinutes" INTEGER NOT NULL DEFAULT 180,
    "status" VARCHAR(16) NOT NULL DEFAULT 'scheduled',
    "endRequested" BOOLEAN NOT NULL DEFAULT false,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "machineName" VARCHAR(64),
    "cloudServerId" TEXT,
    "panelServerId" TEXT,
    "machineCreatedAt" TIMESTAMP(3),
    "readyAt" TIMESTAMP(3),
    "lastActiveAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "match_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "match_server_logins_projectId_login_key" ON "match_server_logins"("projectId", "login");

-- CreateIndex
CREATE INDEX "match_setups_projectId_idx" ON "match_setups"("projectId");

-- CreateIndex
CREATE INDEX "match_setups_createdById_idx" ON "match_setups"("createdById");

-- CreateIndex
CREATE INDEX "match_setup_files_setupId_idx" ON "match_setup_files"("setupId");

-- CreateIndex
CREATE INDEX "match_events_projectId_startsAt_idx" ON "match_events"("projectId", "startsAt");

-- CreateIndex
CREATE INDEX "match_events_status_idx" ON "match_events"("status");

-- CreateIndex
CREATE INDEX "match_events_setupId_idx" ON "match_events"("setupId");

-- CreateIndex
CREATE INDEX "match_events_loginId_idx" ON "match_events"("loginId");

-- CreateIndex
CREATE INDEX "match_events_createdById_idx" ON "match_events"("createdById");

-- AddForeignKey
ALTER TABLE "match_server_logins" ADD CONSTRAINT "match_server_logins_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "hetzner_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_setups" ADD CONSTRAINT "match_setups_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "hetzner_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_setups" ADD CONSTRAINT "match_setups_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_setup_files" ADD CONSTRAINT "match_setup_files_setupId_fkey" FOREIGN KEY ("setupId") REFERENCES "match_setups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "hetzner_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_setupId_fkey" FOREIGN KEY ("setupId") REFERENCES "match_setups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_loginId_fkey" FOREIGN KEY ("loginId") REFERENCES "match_server_logins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

