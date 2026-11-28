-- CreateTable
CREATE TABLE "server_ui_modules" (
    "serverId" TEXT NOT NULL,
    "script" TEXT NOT NULL,
    "modules" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "server_ui_modules_pkey" PRIMARY KEY ("serverId","script")
);

-- AddForeignKey
ALTER TABLE "server_ui_modules" ADD CONSTRAINT "server_ui_modules_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

