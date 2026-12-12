import type { ApiKeyPrincipal } from "@/lib/api-keys/authenticate";
import { getClient } from "@/lib/dbclient";
import { gbxService } from "@/lib/gbx-service";
import { ServerError } from "@/types/responses";
import type { SessionClaims } from "@tmcontrolpanel/shared";
import type { ApiListedServer, ApiMe } from "@tmcontrolpanel/shared/public-api";
import "server-only";

type Role = "Admin" | "Moderator" | "Member";
const RANK: Record<Role, number> = { Member: 0, Moderator: 1, Admin: 2 };

// Account endpoints only make sense for a person; server and group keys have no user behind them
export function requireUserToken(principal: ApiKeyPrincipal): string {
  if (principal.target.type !== "user") {
    throw new ServerError(
      "This endpoint needs a personal token",
      "Unauthorized",
    );
  }
  return principal.target.userId;
}

// The highest role a user holds on each server, and how they got it
export function serverAccess(
  claims: SessionClaims,
): Map<string, { role: Role; access: "panel-admin" | "direct" | "group" }> {
  const result = new Map<
    string,
    { role: Role; access: "panel-admin" | "direct" | "group" }
  >();
  const grant = (id: string, role: Role, access: "direct" | "group") => {
    const current = result.get(id);
    if (!current || RANK[role] > RANK[current.role]) {
      result.set(id, { role, access });
    }
  };
  for (const s of claims.servers) grant(s.id, s.role, "direct");
  for (const g of claims.groups) {
    for (const s of g.servers) grant(s.id, g.role, "group");
  }
  return result;
}

// Prefix matches first, then other substring matches, each alphabetical
export function matchServers<T extends { name: string }>(
  servers: T[],
  q: string | undefined,
): T[] {
  const needle = q?.toLowerCase();
  if (!needle) return servers;
  const rank = (name: string) => {
    const at = name.toLowerCase().indexOf(needle);
    return at < 0 ? -1 : at === 0 ? 0 : 1;
  };
  return servers
    .filter((s) => rank(s.name) >= 0)
    .sort(
      (a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name),
    );
}

export async function listServersFor(
  principal: ApiKeyPrincipal,
  query: { q?: string; limit?: number },
): Promise<ApiListedServer[]> {
  const matched = matchServers(principal.servers, query.q);
  if (principal.target.type !== "user") {
    return matched.slice(0, query.limit);
  }

  const claims = principal.actor.claims;
  const access = serverAccess(claims);
  const page = matched.slice(0, query.limit ?? 100);
  return Promise.all(
    page.map(async (server) => {
      const found = access.get(server.id);
      // A panel admin without a role row still administers every server
      const role: Role = claims.admin ? "Admin" : (found?.role ?? "Member");
      const status = await gbxService.serverStatus(server.id).catch(() => null);
      return {
        ...server,
        role,
        access: claims.admin
          ? ("panel-admin" as const)
          : (found?.access ?? "group"),
        online: status?.isConnected ?? false,
      };
    }),
  );
}

export async function getMeFor(principal: ApiKeyPrincipal): Promise<ApiMe> {
  const userId = requireUserToken(principal);
  const { claims } = principal.actor;
  const user = await getClient().users.findUnique({
    where: { id: userId, deletedAt: null },
    select: { ubiUid: true },
  });
  if (!user) throw new ServerError("Not found", "NotFound");

  const restrictions = principal.restrictions ?? {
    serverIds: null,
    groupIds: null,
    projectIds: null,
  };
  return {
    id: userId,
    login: claims.login,
    displayName: claims.displayName,
    avatarUrl: user.ubiUid
      ? `https://avatars.ubisoft.com/${user.ubiUid}/default_146_146.png`
      : null,
    panelAdmin: claims.admin,
    permissions: claims.permissions,
    serverCount: principal.servers.length,
    groups: claims.groups.map(({ id, name, role }) => ({ id, name, role })),
    cloudProjects: claims.projects,
    token: {
      id: principal.keyId,
      name: principal.name,
      scopes: principal.scopes,
      restricted:
        restrictions.serverIds !== null ||
        restrictions.groupIds !== null ||
        restrictions.projectIds !== null,
      restrictions,
    },
  };
}
