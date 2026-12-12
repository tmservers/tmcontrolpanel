import { doServerActionWithAuth } from "@/lib/actions";
import { actorForLogin } from "@/lib/actor";
import {
  type ApiKeyRestrictions,
  type ResourceTarget,
  parseIdList,
  restrictClaims,
} from "@/lib/api-keys/authenticate";
import config from "@/lib/config";
import { getClient } from "@/lib/dbclient";
import { discordInviteUrl } from "@/lib/discord/invite";
import { DISCORD_CLIENT_ID } from "@/lib/oauth/clients";
import { assertResourceId } from "@/lib/resource-id";
import { hasPermissionSync } from "@/lib/utils";
import {
  type WebhookRow,
  toWebhookRow,
  webhookRowSelect,
} from "@/services/database/webhooks";
import { ServerError, ServerResponse } from "@/types/responses";
import {
  type ApiKeyScope,
  type SessionClaims,
  canViewServer,
  parseApiKeyScopes,
} from "@tmcontrolpanel/shared";
import { Session } from "next-auth";
import "server-only";

export interface DiscordGrantRow {
  id: string;
  // The Discord server (guild) the bot was connected from
  guildName: string | null;
  user: { id: string; nickName: string };
  scopes: ApiKeyScope[];
  limited: boolean;
  createdAt: Date;
  lastUsedAt: Date | null;
  // Same rule as Settings: the linked user, or a holder of api-keys:revoke
  canRevoke: boolean;
}

export interface DiscordIntegration {
  botUrl: string;
  inviteUrl: string | null;
  grants: DiscordGrantRow[];
  webhooks: WebhookRow[];
}

// Whether a grant's token can act on the target right now, with the user's live roles
export function grantReaches(
  claims: SessionClaims,
  restrictions: ApiKeyRestrictions,
  target: ResourceTarget,
  groupIdsOfServer: string[],
): boolean {
  const { serverIds, groupIds, projectIds } = restrictions;
  const restricted = !!serverIds || !!groupIds || !!projectIds;
  if (restricted && claims.admin) {
    // An admin's restricted token is Admin of exactly the listed resources
    return target.type === "server"
      ? !!serverIds?.includes(target.serverId) ||
          groupIdsOfServer.some((id) => groupIds?.includes(id))
      : !!groupIds?.includes(target.groupId);
  }
  const narrowed = restrictClaims(claims, restrictions);
  return target.type === "server"
    ? canViewServer(narrowed, target.serverId)
    : narrowed.admin || narrowed.groups.some((g) => g.id === target.groupId);
}

const GRANT_LIMIT = 500;

async function loadIntegration(
  session: Session,
  target: ResourceTarget,
): Promise<DiscordIntegration> {
  const botUrl = config.DISCORD_BOT.URL;
  if (!botUrl) {
    throw new ServerError("The Discord integration is turned off", "NotFound");
  }
  const db = getClient();
  const groupIdsOfServer =
    target.type === "server"
      ? (
          await db.groupServers.findMany({
            where: {
              serverId: target.serverId,
              group: { deletedAt: null },
            },
            select: { groupId: true },
          })
        ).map((gs) => gs.groupId)
      : [];

  const candidates = await db.oAuthGrants.findMany({
    where: {
      clientId: DISCORD_CLIENT_ID,
      revokedAt: null,
      user: { deletedAt: null },
    },
    include: { user: { select: { id: true, login: true, nickName: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: GRANT_LIMIT,
  });

  const canRevokeAny = hasPermissionSync(session, ["api-keys:revoke"]);
  const claimsByUser = new Map<string, SessionClaims>();
  const grants: DiscordGrantRow[] = [];
  const grantIds: string[] = [];
  for (const g of candidates) {
    const restrictions: ApiKeyRestrictions = {
      serverIds: parseIdList(g.restrictServerIds),
      groupIds: parseIdList(g.restrictGroupIds),
      projectIds: parseIdList(g.restrictProjectIds),
    };
    let claims = claimsByUser.get(g.userId);
    if (!claims) {
      claims = (await actorForLogin(g.user.login)).claims;
      claimsByUser.set(g.userId, claims);
    }
    if (!grantReaches(claims, restrictions, target, groupIdsOfServer)) continue;
    grantIds.push(g.id);
    grants.push({
      id: g.id,
      guildName: g.label,
      user: { id: g.user.id, nickName: g.user.nickName },
      scopes: parseApiKeyScopes(g.scopes),
      limited: !!(
        restrictions.serverIds ||
        restrictions.groupIds ||
        restrictions.projectIds
      ),
      createdAt: g.createdAt,
      lastUsedAt: g.lastUsedAt,
      canRevoke: g.userId === session.user.id || canRevokeAny,
    });
  }

  // Token use is newer than the refresh timestamp of the grant, so take the later of both
  const used = await db.apiKeys.findMany({
    where: { grantId: { in: grantIds } },
    select: { grantId: true, lastUsedAt: true },
  });
  for (const { grantId, lastUsedAt } of used) {
    const row = grants.find((g) => g.id === grantId);
    if (row && lastUsedAt && (!row.lastUsedAt || lastUsedAt > row.lastUsedAt)) {
      row.lastUsedAt = lastUsedAt;
    }
  }

  const hooks = await db.webhooks.findMany({
    where: {
      clientId: DISCORD_CLIENT_ID,
      deletedAt: null,
      ...(target.type === "server"
        ? { serverId: target.serverId }
        : { groupId: target.groupId }),
    },
    select: webhookRowSelect,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });

  return {
    botUrl,
    inviteUrl: discordInviteUrl(config.DISCORD_BOT.APPLICATION_ID),
    grants,
    webhooks: hooks.map(toWebhookRow),
  };
}

// Admins of the server (directly or through a group) and panel admins
export async function getServerDiscord(
  serverId: string,
): Promise<ServerResponse<DiscordIntegration>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(
    [`servers:${serverId}:admin`, `group:servers:${serverId}:admin`],
    (session) => loadIntegration(session, { type: "server", serverId }),
  );
}

export async function getGroupDiscord(
  groupId: string,
): Promise<ServerResponse<DiscordIntegration>> {
  assertResourceId(groupId);
  return doServerActionWithAuth([`groups:${groupId}:admin`], (session) =>
    loadIntegration(session, { type: "group", groupId }),
  );
}

// Lets the UI hide every Discord entry point while the integration is off
export async function getDiscordStatus(): Promise<
  ServerResponse<{ enabled: boolean }>
> {
  return doServerActionWithAuth([], async () => ({
    enabled: config.DISCORD_BOT.URL !== "",
  }));
}
