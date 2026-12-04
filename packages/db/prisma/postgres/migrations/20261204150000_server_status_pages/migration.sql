-- CreateTable
CREATE TABLE "server_status_pages" (
    "serverId" TEXT NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "showPlayers" BOOLEAN NOT NULL DEFAULT true,
    "showLeaderboard" BOOLEAN NOT NULL DEFAULT true,
    "showMatches" BOOLEAN NOT NULL DEFAULT true,
    "showRecords" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "server_status_pages_pkey" PRIMARY KEY ("serverId")
);

-- CreateIndex
CREATE UNIQUE INDEX "server_status_pages_slug_key" ON "server_status_pages"("slug");

-- AddForeignKey
ALTER TABLE "server_status_pages" ADD CONSTRAINT "server_status_pages_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
