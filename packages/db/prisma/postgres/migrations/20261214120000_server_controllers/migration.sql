-- CreateTable
CREATE TABLE "server_controllers" (
    "serverId" TEXT NOT NULL,
    "type" VARCHAR(32) NOT NULL,
    "projectId" TEXT NOT NULL,
    "cloudServerId" VARCHAR(128) NOT NULL,
    "container" VARCHAR(128) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "server_controllers_pkey" PRIMARY KEY ("serverId")
);

-- CreateIndex
CREATE INDEX "server_controllers_projectId_idx" ON "server_controllers"("projectId");

-- AddForeignKey
ALTER TABLE "server_controllers" ADD CONSTRAINT "server_controllers_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "server_controllers" ADD CONSTRAINT "server_controllers_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "hetzner_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

