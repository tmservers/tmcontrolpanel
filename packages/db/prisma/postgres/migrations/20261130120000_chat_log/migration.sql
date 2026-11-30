-- AlterTable
ALTER TABLE "servers" ADD COLUMN     "chatLogEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "chatLogRetentionDays" INTEGER NOT NULL DEFAULT 30;

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" TEXT NOT NULL,
    "serverId" TEXT NOT NULL,
    "login" TEXT NOT NULL,
    "nickName" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "chat_messages_serverId_createdAt_idx" ON "chat_messages"("serverId", "createdAt");

-- CreateIndex
CREATE INDEX "chat_messages_serverId_login_createdAt_idx" ON "chat_messages"("serverId", "login", "createdAt");

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
