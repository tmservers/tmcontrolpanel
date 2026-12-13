-- CreateTable
CREATE TABLE "user_dashboard_shares" (
    "id" TEXT NOT NULL,
    "dashboardId" TEXT NOT NULL,
    "userId" TEXT,
    "groupId" TEXT,
    "canEdit" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_dashboard_shares_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_dashboard_shares_userId_idx" ON "user_dashboard_shares"("userId");

-- CreateIndex
CREATE INDEX "user_dashboard_shares_groupId_idx" ON "user_dashboard_shares"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "user_dashboard_shares_dashboardId_userId_key" ON "user_dashboard_shares"("dashboardId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "user_dashboard_shares_dashboardId_groupId_key" ON "user_dashboard_shares"("dashboardId", "groupId");

-- AddForeignKey
ALTER TABLE "user_dashboard_shares" ADD CONSTRAINT "user_dashboard_shares_dashboardId_fkey" FOREIGN KEY ("dashboardId") REFERENCES "user_dashboards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_dashboard_shares" ADD CONSTRAINT "user_dashboard_shares_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_dashboard_shares" ADD CONSTRAINT "user_dashboard_shares_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

