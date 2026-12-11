"use server";

import { ACCOUNT_DELETE_CONFIRMATION } from "@/lib/account";
import { doServerActionWithAuth } from "@/lib/actions";
import { getClient } from "@/lib/dbclient";
import { logger } from "@/lib/logger";
import { disconnectTmevents } from "@/lib/tmevents/oauth";
import { ServerError, ServerResponse } from "@/types/responses";
import { Prisma } from "@tmcontrolpanel/db";
import { auditLogData } from "./server-only/audit-logs";

/**
 * Erases the signed-in user's account. The users row stays as a bare player
 * (login and nickname) because results and bans other people rely on point at it.
 */
export async function deleteOwnAccount(
  confirmation: string,
): Promise<ServerResponse> {
  return doServerActionWithAuth([], async (session) => {
    if (confirmation !== ACCOUNT_DELETE_CONFIRMATION) {
      throw new ServerError("Confirmation does not match", "InvalidInput");
    }

    const db = getClient();
    const userId = session.user.id;

    await db.$transaction(
      async (tx) => {
        const user = await tx.users.findUnique({
          where: { id: userId, deletedAt: null },
          select: { login: true, admin: true },
        });
        if (!user) throw new ServerError("User not found", "UserNotFound");
        const { login } = user;

        // The panel must always keep someone who can manage it
        if (user.admin) {
          const otherAdmins = await tx.users.count({
            where: {
              admin: true,
              authenticated: true,
              deletedAt: null,
              id: { not: userId },
            },
          });
          if (otherAdmins === 0) {
            throw new ServerError(
              "You are the only admin. Make someone else admin before deleting your account.",
              "LastAdmin",
            );
          }
        }

        // Account data: access, roles, notifications and API keys (dead without the creator's roles anyway)
        await tx.notifications.deleteMany({ where: { userId } });
        await tx.groupMember.deleteMany({ where: { userId } });
        await tx.cloudProjectUser.deleteMany({ where: { userId } });
        await tx.userServers.deleteMany({ where: { userId } });
        await tx.apiKeys.deleteMany({
          where: { OR: [{ createdById: userId }, { userId }] },
        });

        // Personal player data nobody else relies on
        await tx.codriverRequests.deleteMany({
          where: { OR: [{ userId }, { login }] },
        });
        await tx.chatMessages.deleteMany({ where: { login } });
        await tx.chatMessages.updateMany({
          where: { recipient: login },
          data: { recipient: null },
        });
        await tx.playerSessions.deleteMany({ where: { login } });

        // Shared things keep working, they just lose who made them
        await tx.auditLogs.updateMany({
          where: { userId },
          data: { userId: null },
        });
        await tx.webhooks.updateMany({
          where: { createdById: userId },
          data: { createdById: null },
        });
        await tx.serverSnapshots.updateMany({
          where: { createdById: userId },
          data: { createdById: null },
        });
        await tx.matchSetups.updateMany({
          where: { createdById: userId },
          data: { createdById: null },
        });
        await tx.matchEvents.updateMany({
          where: { createdById: userId },
          data: { createdById: null },
        });
        await tx.codriverAccessRules.updateMany({
          where: { createdById: userId },
          data: { createdById: null },
        });
        await tx.groupBans.updateMany({
          where: { bannedById: userId },
          data: { bannedById: null },
        });
        await tx.plugins.updateMany({
          where: { ownerId: userId },
          data: { ownerId: null },
        });
        await tx.pluginVersions.updateMany({
          where: { uploadedById: userId },
          data: { uploadedById: null },
        });
        await tx.serverPlugins.updateMany({
          where: { installedById: userId },
          data: { installedById: null },
        });

        // Back to a plain player; signing in again starts a fresh account
        await tx.users.update({
          where: { id: userId },
          data: {
            admin: false,
            permissions: [],
            authenticated: false,
            ubiUid: null,
            guideCompletedAt: null,
            hotkeys: Prisma.DbNull,
            path: "",
          },
        });

        await tx.auditLogs.create({
          data: auditLogData(null, userId, "user.delete-self"),
        });
      },
      // Chat and sessions are matched by login only, which can take a while on big tables
      { timeout: 30_000 },
    );

    try {
      await disconnectTmevents(userId);
    } catch (error) {
      logger.warn({ error }, "Could not unlink Trackmania Events on delete");
    }
  });
}
