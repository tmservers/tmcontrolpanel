import { doServerActionWithAuth } from "@/lib/actions";
import { parseIdList } from "@/lib/api-keys/authenticate";
import { getClient } from "@/lib/dbclient";
import { oauthClientName } from "@/lib/oauth/clients";
import { hasPermissionSync } from "@/lib/utils";
import { ServerError, ServerResponse } from "@/types/responses";
import { type ApiKeyScope, parseApiKeyScopes } from "@tmcontrolpanel/shared";
import "server-only";

export interface OAuthGrantRow {
  id: string;
  clientId: string;
  clientName: string;
  label: string | null;
  scopes: ApiKeyScope[];
  restrictions: {
    serverIds: string[] | null;
    groupIds: string[] | null;
    projectIds: string[] | null;
  };
  // Set when an admin lists grants of everyone
  user: { id: string; nickName: string } | null;
  createdAt: Date;
  lastUsedAt: Date | null;
}

// Active grants of the signed-in user, or of everyone for holders of api-keys:view
export async function getOAuthGrants(
  all = false,
): Promise<ServerResponse<OAuthGrantRow[]>> {
  return doServerActionWithAuth([], async (session) => {
    if (
      all &&
      !hasPermissionSync(session, ["api-keys:view", "api-keys:revoke"])
    ) {
      throw new ServerError("Unauthorized", "Unauthorized");
    }
    const db = getClient();
    const grants = await db.oAuthGrants.findMany({
      where: {
        revokedAt: null,
        ...(!all && { userId: session.user.id }),
      },
      include: { user: { select: { id: true, nickName: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 500,
    });
    const used = await db.apiKeys.findMany({
      where: { grantId: { in: grants.map((g) => g.id) } },
      select: { grantId: true, lastUsedAt: true },
    });
    const lastUsed = new Map<string, Date>();
    for (const { grantId, lastUsedAt } of used) {
      const known = grantId ? lastUsed.get(grantId) : undefined;
      if (grantId && lastUsedAt && (!known || lastUsedAt > known)) {
        lastUsed.set(grantId, lastUsedAt);
      }
    }
    return grants.map((g) => {
      const tokenUse = lastUsed.get(g.id) ?? null;
      const refreshUse = g.lastUsedAt;
      return {
        id: g.id,
        clientId: g.clientId,
        clientName: oauthClientName(g.clientId),
        label: g.label,
        scopes: parseApiKeyScopes(g.scopes),
        restrictions: {
          serverIds: parseIdList(g.restrictServerIds),
          groupIds: parseIdList(g.restrictGroupIds),
          projectIds: parseIdList(g.restrictProjectIds),
        },
        user: all ? g.user : null,
        createdAt: g.createdAt,
        lastUsedAt:
          tokenUse && refreshUse
            ? tokenUse > refreshUse
              ? tokenUse
              : refreshUse
            : (tokenUse ?? refreshUse),
      };
    });
  });
}
