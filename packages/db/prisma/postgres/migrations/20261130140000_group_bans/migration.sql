-- CreateTable
CREATE TABLE "group_bans" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "login" TEXT NOT NULL,
    "nickName" TEXT NOT NULL DEFAULT '',
    "reason" VARCHAR(255) NOT NULL DEFAULT '',
    "expiresAt" TIMESTAMP(3),
    "bannedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "group_bans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_bans_login_idx" ON "group_bans"("login");

-- CreateIndex
CREATE UNIQUE INDEX "group_bans_groupId_login_key" ON "group_bans"("groupId", "login");

-- AddForeignKey
ALTER TABLE "group_bans" ADD CONSTRAINT "group_bans_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_bans" ADD CONSTRAINT "group_bans_bannedById_fkey" FOREIGN KEY ("bannedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
