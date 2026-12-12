import { type Actor, actorForLogin, actorHasPermission } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { logger } from "@/lib/logger";
import { ServerError } from "@/types/responses";
import {
  type ApiKeyScope,
  parseApiKeyScopes,
  serverPermissions,
  type SessionClaims,
  sessionClaimsSchema,
} from "@tmcontrolpanel/shared";
import "server-only";
import { bearerApiKeyToken, hashApiKeyToken } from "./token";

export const GROUP_ADMIN = ["groups:id:admin"] as const;

// How often lastUsedAt is written; a busy key would otherwise write on every request
const LAST_USED_INTERVAL_MS = 60_000;

// What a server or group key, or a webhook, belongs to
export type ResourceTarget =
  | { type: "server"; serverId: string }
  | { type: "group"; groupId: string };

export type ApiKeyTarget = ResourceTarget | { type: "user"; userId: string };

// Allow-lists of a user token; null means everything the user can reach
export interface ApiKeyRestrictions {
  serverIds: string[] | null;
  groupIds: string[] | null;
  projectIds: string[] | null;
}

export interface ApiKeyServer {
  id: string;
  name: string;
  description: string;
}

export interface ApiKeyPrincipal {
  keyId: string;
  name: string;
  scopes: ApiKeyScope[];
  target: ApiKeyTarget;
  // What the key can reach right now: its server, or the group's current servers
  servers: ApiKeyServer[];
  actor: Actor;
  // User tokens only: the allow-lists the token was created with
  restrictions?: ApiKeyRestrictions;
  // OAuth tokens only: the client and grant that issued the token
  clientId?: string;
  grantId?: string;
}

function invalid(message: string): ServerError {
  return new ServerError(message, "InvalidApiKey");
}

// Exactly one target; a row with neither or both is never trusted
export function apiKeyTarget(key: {
  serverId: string | null;
  groupId: string | null;
  userId?: string | null;
}): ApiKeyTarget {
  const set = [key.serverId, key.groupId, key.userId].filter(Boolean).length;
  if (set !== 1) throw invalid("Invalid API key");
  if (key.serverId) return { type: "server", serverId: key.serverId };
  if (key.groupId) return { type: "group", groupId: key.groupId };
  return { type: "user", userId: key.userId! };
}

// Whether someone may hold a key for this target: admin of it, or a panel admin
export function canManageApiKeysFor(
  actor: Actor,
  target: ApiKeyTarget,
): boolean {
  switch (target.type) {
    case "server":
      return actorHasPermission(
        actor,
        serverPermissions.admin,
        target.serverId,
      );
    case "group":
      return actorHasPermission(actor, GROUP_ADMIN, target.groupId);
    case "user":
      // Personal tokens belong to their user alone
      return !!actor.userId && actor.userId === target.userId;
  }
}

// A stored allow-list; anything but an array of ids fails closed to an empty list
export function parseIdList(value: unknown): string[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === "string");
}

export function isRestricted(r: ApiKeyRestrictions): boolean {
  return r.serverIds !== null || r.groupIds !== null || r.projectIds !== null;
}

type ClaimServer = { id: string; name: string };

// Everything a panel admin's restricted token may reach, as Admin
export interface AdminReach {
  servers: ClaimServer[];
  groups: { id: string; name: string; servers: ClaimServer[] }[];
  projects: ClaimServer[];
}

// Narrows a user's live claims to a token's allow-lists. Restricted tokens drop the panel-admin
// flag and panel-wide permissions, so a panel admin acts as Admin of the listed resources only.
export function restrictClaims(
  claims: SessionClaims,
  r: ApiKeyRestrictions,
  adminReach?: AdminReach,
): SessionClaims {
  if (!isRestricted(r)) return claims;
  const allow = (list: string[] | null, id: string) =>
    list === null || list.includes(id);
  // An empty server list means "no direct servers" (group-only token), so it cannot also hide group servers
  const groupServers = <T extends ClaimServer>(servers: T[]) =>
    servers.filter(
      (s) => r.serverIds?.length === 0 || allow(r.serverIds, s.id),
    );

  if (claims.admin) {
    const reach = adminReach ?? { servers: [], groups: [], projects: [] };
    return sessionClaimsSchema.parse({
      ...claims,
      admin: false,
      permissions: [],
      servers: reach.servers.map((s) => ({ ...s, role: "Admin" })),
      groups: reach.groups.map((g) => ({
        ...g,
        role: "Admin",
        servers: groupServers(g.servers),
      })),
      adminGroups: [],
      projects: reach.projects.map((p) => ({ ...p, role: "Admin" })),
    });
  }

  // A server-only token (empty group list) still reaches listed servers the user holds through a group
  const viaGroups =
    r.groupIds?.length === 0 && r.serverIds
      ? claims.groups.flatMap((g) =>
          g.servers
            .filter((s) => r.serverIds!.includes(s.id))
            .map((s) => ({ id: s.id, name: s.name, role: g.role })),
        )
      : [];
  const direct = claims.servers.filter((s) => allow(r.serverIds, s.id));

  return sessionClaimsSchema.parse({
    ...claims,
    permissions: [],
    servers: [
      ...direct,
      ...new Map(
        viaGroups
          .filter((s) => !direct.some((d) => d.id === s.id))
          .map((s) => [s.id, s]),
      ).values(),
    ],
    groups: claims.groups
      .filter((g) => allow(r.groupIds, g.id))
      .map((g) => ({ ...g, servers: groupServers(g.servers) })),
    adminGroups: [],
    projects: claims.projects.filter((p) => allow(r.projectIds, p.id)),
  });
}

async function loadAdminReach(r: ApiKeyRestrictions): Promise<AdminReach> {
  const db = getClient();
  const ids = (list: string[] | null) => list && { id: { in: list } };
  const [servers, groups, projects] = await Promise.all([
    db.servers.findMany({
      where: { deletedAt: null, ...ids(r.serverIds) },
      select: { id: true, name: true },
    }),
    db.groups.findMany({
      where: { deletedAt: null, ...ids(r.groupIds) },
      select: {
        id: true,
        name: true,
        groupServers: {
          where: { server: { deletedAt: null } },
          select: { server: { select: { id: true, name: true } } },
        },
      },
    }),
    db.cloudProjects.findMany({
      where: { deletedAt: null, ...ids(r.projectIds) },
      select: { id: true, name: true },
    }),
  ]);
  return {
    servers,
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      servers: g.groupServers.map((gs) => gs.server),
    })),
    projects,
  };
}

// Servers the claims can reach directly or through a group; a panel admin reaches all of them
async function reachableServers(
  claims: SessionClaims,
): Promise<ApiKeyServer[]> {
  const ids = new Set(claims.servers.map((s) => s.id));
  for (const group of claims.groups) {
    for (const server of group.servers) ids.add(server.id);
  }
  if (!claims.admin && ids.size === 0) return [];
  return getClient().servers.findMany({
    where: {
      deletedAt: null,
      ...(!claims.admin && { id: { in: [...ids] } }),
    },
    select: { id: true, name: true, description: true },
    orderBy: { name: "asc" },
  });
}

// Claims for a key: only its target, never the creator's other roles or panel-admin flag
export function apiKeyClaims(
  creator: Actor,
  target: ApiKeyTarget,
  servers: ApiKeyServer[],
  groupName = "",
) {
  const summaries = servers.map(({ id, name }) => ({ id, name }));
  return sessionClaimsSchema.parse({
    id: creator.claims.id,
    login: creator.login,
    displayName: creator.displayName,
    admin: false,
    permissions: [],
    servers:
      target.type === "server"
        ? summaries.map((s) => ({ ...s, role: "Admin" }))
        : [],
    groups:
      target.type === "group"
        ? [
            {
              id: target.groupId,
              name: groupName,
              role: "Admin",
              servers: summaries,
            },
          ]
        : [],
    adminGroups: [],
    projects: [],
  });
}

async function touchLastUsed(
  id: string,
  lastUsedAt: Date | null,
  now: Date,
): Promise<void> {
  if (
    lastUsedAt &&
    now.getTime() - lastUsedAt.getTime() < LAST_USED_INTERVAL_MS
  )
    return;
  try {
    await getClient().apiKeys.update({
      where: { id },
      data: { lastUsedAt: now },
    });
  } catch (error) {
    // Bookkeeping only; never fail the request over it
    logger.warn(
      {
        meta: { type: "api", module: "api-keys", function: "touchLastUsed" },
        error,
      },
      "Could not update API key last use",
    );
  }
}

// Resolves an Authorization header to the key's narrowed actor, or throws InvalidApiKey
export async function authenticateApiKey(
  header: string | null,
  now = new Date(),
): Promise<ApiKeyPrincipal> {
  const token = bearerApiKeyToken(header);
  if (!token) throw invalid("Missing or malformed API key");

  const key = await getClient().apiKeys.findUnique({
    where: { hash: hashApiKeyToken(token) },
    select: {
      id: true,
      name: true,
      scopes: true,
      serverId: true,
      groupId: true,
      userId: true,
      restrictServerIds: true,
      restrictGroupIds: true,
      restrictProjectIds: true,
      label: true,
      clientId: true,
      grantId: true,
      expiresAt: true,
      revokedAt: true,
      deletedAt: true,
      lastUsedAt: true,
      createdBy: { select: { login: true } },
      user: { select: { login: true, deletedAt: true } },
      server: {
        select: { id: true, name: true, description: true, deletedAt: true },
      },
      group: {
        select: {
          id: true,
          name: true,
          deletedAt: true,
          groupServers: {
            where: { server: { deletedAt: null } },
            select: {
              server: { select: { id: true, name: true, description: true } },
            },
          },
        },
      },
    },
  });

  if (!key || key.deletedAt) throw invalid("Invalid API key");
  if (key.revokedAt) throw invalid("API key has been revoked");
  if (key.expiresAt && key.expiresAt <= now) {
    throw invalid("API key has expired");
  }

  const target = apiKeyTarget(key);
  if (target.type === "user") {
    return authenticateUserToken(key, target, now);
  }

  let servers: ApiKeyServer[];
  if (target.type === "server") {
    if (!key.server || key.server.deletedAt) throw invalid("Invalid API key");
    const { id, name, description } = key.server;
    servers = [{ id, name, description }];
  } else {
    if (!key.group || key.group.deletedAt) throw invalid("Invalid API key");
    servers = key.group.groupServers.map((gs) => gs.server);
  }

  // Live roles: a demoted, removed or deleted creator's keys stop working
  const creator = await actorForLogin(key.createdBy.login);
  if (!canManageApiKeysFor(creator, target)) {
    throw invalid("API key is no longer valid");
  }

  await touchLastUsed(key.id, key.lastUsedAt, now);

  return {
    keyId: key.id,
    name: key.name,
    scopes: parseApiKeyScopes(key.scopes),
    target,
    servers,
    actor: {
      userId: creator.userId,
      login: creator.login,
      displayName: `${key.name} (API key)`,
      claims: apiKeyClaims(creator, target, servers, key.group?.name),
      apiKeyId: key.id,
    },
  };
}

type UserTokenRow = {
  id: string;
  name: string;
  scopes: unknown;
  label: string | null;
  clientId: string | null;
  grantId: string | null;
  lastUsedAt: Date | null;
  restrictServerIds: unknown;
  restrictGroupIds: unknown;
  restrictProjectIds: unknown;
  user: { login: string; deletedAt: Date | null } | null;
};

// A user token acts as its user with live roles, narrowed to the token's allow-lists
async function authenticateUserToken(
  key: UserTokenRow,
  target: Extract<ApiKeyTarget, { type: "user" }>,
  now: Date,
): Promise<ApiKeyPrincipal> {
  if (!key.user || key.user.deletedAt) throw invalid("Invalid API key");

  const user = await actorForLogin(key.user.login);
  if (user.userId !== target.userId) throw invalid("Invalid API key");

  const restrictions: ApiKeyRestrictions = {
    serverIds: parseIdList(key.restrictServerIds),
    groupIds: parseIdList(key.restrictGroupIds),
    projectIds: parseIdList(key.restrictProjectIds),
  };
  const restricted = isRestricted(restrictions);
  const adminReach =
    restricted && user.claims.admin
      ? await loadAdminReach(restrictions)
      : undefined;
  const claims = restrictClaims(user.claims, restrictions, adminReach);
  const servers = await reachableServers(claims);

  // A restricted token whose user lost access to everything it lists is dead
  if (
    restricted &&
    servers.length === 0 &&
    claims.groups.length === 0 &&
    claims.projects.length === 0
  ) {
    throw invalid("API key is no longer valid");
  }

  await touchLastUsed(key.id, key.lastUsedAt, now);

  return {
    keyId: key.id,
    name: key.name,
    scopes: parseApiKeyScopes(key.scopes),
    target,
    servers,
    restrictions,
    ...(key.clientId && { clientId: key.clientId }),
    ...(key.grantId && { grantId: key.grantId }),
    actor: {
      userId: user.userId,
      login: user.login,
      displayName: `${user.displayName} (via ${key.label || "personal token"})`,
      claims,
      apiKeyId: key.id,
    },
  };
}

export function hasApiKeyScope(
  principal: ApiKeyPrincipal,
  scope: ApiKeyScope,
): boolean {
  return principal.scopes.includes(scope);
}
