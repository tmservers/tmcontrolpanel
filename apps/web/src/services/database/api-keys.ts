import { doServerActionWithAuth } from "@/lib/actions";
import { actorForLogin, actorFromSession } from "@/lib/actor";
import { parseIdList } from "@/lib/api-keys/authenticate";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import { PaginationResponse, ServerResponse } from "@/types/responses";
import { PaginationState } from "@tanstack/react-table";
import { Prisma } from "@tmcontrolpanel/db";
import {
  type ApiKeyScope,
  parseApiKeyScopes,
  reachesAllServers,
} from "@tmcontrolpanel/shared";
import "server-only";

export const apiKeyRowSelect = Prisma.validator<Prisma.ApiKeysSelect>()({
  id: true,
  name: true,
  prefix: true,
  scopes: true,
  serverId: true,
  groupId: true,
  userId: true,
  label: true,
  restrictServerIds: true,
  restrictGroupIds: true,
  restrictProjectIds: true,
  expiresAt: true,
  lastUsedAt: true,
  revokedAt: true,
  createdAt: true,
  server: { select: { id: true, name: true } },
  group: { select: { id: true, name: true } },
  user: { select: { id: true, nickName: true } },
  createdBy: { select: { id: true, login: true, nickName: true } },
});

type ApiKeyRecord = Prisma.ApiKeysGetPayload<{
  select: typeof apiKeyRowSelect;
}>;

// A key as the panel shows it; the token itself is never readable after creation
export interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  scopes: ApiKeyScope[];
  target: { type: "server" | "group" | "user"; id: string; name: string };
  // Client context of a user token
  label: string | null;
  // Allow-lists of a user token; null means unrestricted
  restrictions: {
    serverIds: string[] | null;
    groupIds: string[] | null;
    projectIds: string[] | null;
  };
  createdBy: { id: string; login: string; nickName: string };
  createdAt: Date;
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

export function toApiKeyRow(key: ApiKeyRecord): ApiKeyRow {
  const target = key.user
    ? { type: "user" as const, id: key.user.id, name: key.user.nickName }
    : key.group
      ? { type: "group" as const, id: key.group.id, name: key.group.name }
      : {
          type: "server" as const,
          id: key.server?.id ?? key.serverId ?? "",
          name: key.server?.name ?? "",
        };
  return {
    id: key.id,
    name: key.name,
    prefix: key.prefix,
    scopes: parseApiKeyScopes(key.scopes),
    target,
    label: key.label,
    restrictions: {
      serverIds: parseIdList(key.restrictServerIds),
      groupIds: parseIdList(key.restrictGroupIds),
      projectIds: parseIdList(key.restrictProjectIds),
    },
    createdBy: key.createdBy,
    createdAt: key.createdAt,
    expiresAt: key.expiresAt,
    lastUsedAt: key.lastUsedAt,
    revokedAt: key.revokedAt,
  };
}

const newestFirst = [{ createdAt: "desc" as const }, { id: "asc" as const }];

// A server's own keys, and the group keys that can reach it, for its admins
export async function getServerApiKeys(
  serverId: string,
): Promise<ServerResponse<{ own: ApiKeyRow[]; viaGroups: ApiKeyRow[] }>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(
    [`servers:${serverId}:admin`, `group:servers:${serverId}:admin`],
    async () => {
      const db = getClient();
      const [own, viaGroups] = await Promise.all([
        db.apiKeys.findMany({
          where: { serverId, deletedAt: null },
          select: apiKeyRowSelect,
          orderBy: newestFirst,
        }),
        db.apiKeys.findMany({
          where: {
            deletedAt: null,
            group: {
              deletedAt: null,
              groupServers: { some: { serverId } },
            },
          },
          select: apiKeyRowSelect,
          orderBy: newestFirst,
        }),
      ]);
      return {
        own: own.map(toApiKeyRow),
        viaGroups: viaGroups.map(toApiKeyRow),
      };
    },
  );
}

// A group's keys, for every admin of the group
export async function getGroupApiKeys(
  groupId: string,
): Promise<ServerResponse<ApiKeyRow[]>> {
  assertResourceId(groupId);
  return doServerActionWithAuth([`groups:${groupId}:admin`], async () => {
    const keys = await getClient().apiKeys.findMany({
      where: { groupId, deletedAt: null },
      select: apiKeyRowSelect,
      orderBy: newestFirst,
    });
    return keys.map(toApiKeyRow);
  });
}

// Sorting on these only; the field ends up in a Prisma orderBy
const SORTABLE = new Set(["name", "createdAt", "lastUsedAt", "expiresAt"]);

// Every key, for the admin overview
export async function getApiKeysPaginated(
  pagination: PaginationState,
  sorting: { field: string; order: "asc" | "desc" },
  filter: string,
): Promise<ServerResponse<PaginationResponse<ApiKeyRow>>> {
  return doServerActionWithAuth(
    ["api-keys:view", "api-keys:revoke"],
    async () => {
      const db = getClient();
      const where: Prisma.ApiKeysWhereInput = {
        deletedAt: null,
        grantId: null,
        ...(filter && {
          OR: [
            { name: { contains: filter } },
            { prefix: { contains: filter } },
            { server: { name: { contains: filter } } },
            { group: { name: { contains: filter } } },
            { user: { nickName: { contains: filter } } },
          ],
        }),
      };
      const field = SORTABLE.has(sorting.field) ? sorting.field : "createdAt";
      const [keys, totalCount] = await Promise.all([
        db.apiKeys.findMany({
          where,
          select: apiKeyRowSelect,
          orderBy: [{ [field]: sorting.order }, { id: "asc" }],
          skip: pagination.pageIndex * pagination.pageSize,
          take: pagination.pageSize,
        }),
        db.apiKeys.count({ where }),
      ]);
      return { data: keys.map(toApiKeyRow), totalCount };
    },
  );
}

// The signed-in user's own tokens
export async function getMyApiTokens(): Promise<ServerResponse<ApiKeyRow[]>> {
  return doServerActionWithAuth([], async (session) => {
    const keys = await getClient().apiKeys.findMany({
      // OAuth access tokens belong to a grant and are managed under Connected apps
      where: { userId: session.user.id, grantId: null, deletedAt: null },
      select: apiKeyRowSelect,
      orderBy: newestFirst,
    });
    return keys.map(toApiKeyRow);
  });
}

export interface ApiTokenTargets {
  servers: { id: string; name: string }[];
  groups: { id: string; name: string }[];
  // The user reaches every server, so empty lists need an explicit full-access choice
  requiresExplicitChoice: boolean;
}

// What a personal token can be restricted to: whatever the user reaches right now
export async function getApiTokenTargets(): Promise<
  ServerResponse<ApiTokenTargets>
> {
  return doServerActionWithAuth([], async (session) => {
    const { claims } = await actorForLogin(actorFromSession(session).login);
    if (claims.admin) {
      const db = getClient();
      const [servers, groups] = await Promise.all([
        db.servers.findMany({
          where: { deletedAt: null },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        }),
        db.groups.findMany({
          where: { deletedAt: null },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        }),
      ]);
      return { servers, groups, requiresExplicitChoice: true };
    }
    const servers = new Map<string, { id: string; name: string }>();
    for (const s of claims.servers)
      servers.set(s.id, { id: s.id, name: s.name });
    for (const g of claims.groups) {
      for (const s of g.servers) servers.set(s.id, { id: s.id, name: s.name });
    }
    const byName = (a: { name: string }, b: { name: string }) =>
      a.name.localeCompare(b.name);
    return {
      requiresExplicitChoice: reachesAllServers(claims),
      servers: [...servers.values()].sort(byName),
      groups: claims.groups
        .map((g) => ({ id: g.id, name: g.name }))
        .sort(byName),
    };
  });
}
