import { type Actor, actorHasPermission, requirePermission } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { ServerError } from "@/types/responses";
import type { ApiGroup, ApiMember } from "@tmcontrolpanel/shared/public-api";
import "server-only";

// Reads behind the public API's group and member endpoints, scoped to what the actor may see

export const GROUP_VIEW_ALL = ["groups:view", "groups:edit"] as const;
export const GROUP_EDIT = ["groups:edit", "groups:id:admin"] as const;
export const GROUP_MEMBERS_READ = [
  "groups:view",
  "groups:edit",
  "groups:id:moderator",
  "groups:id:admin",
] as const;
// Same bar as the panel's server edit form, which is where direct roles are managed
export const SERVER_MEMBERS = ["servers:edit", "servers:id:admin"] as const;

const groupSelect = {
  id: true,
  name: true,
  description: true,
  public: true,
  shareRecords: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { groupMembers: true } },
  groupServers: {
    where: { server: { deletedAt: null } },
    select: { server: { select: { id: true, name: true } } },
  },
} as const;

type GroupRow = {
  id: string;
  name: string;
  description: string;
  public: boolean;
  shareRecords: boolean;
  createdAt: Date;
  updatedAt: Date;
  _count: { groupMembers: number };
  groupServers: { server: { id: string; name: string } }[];
};

// Panel admins and groups:view/edit holders see every group, everyone else their memberships
const seesAllGroups = (actor: Actor) =>
  actorHasPermission(actor, GROUP_VIEW_ALL);

// Claims are loaded with the token, so a group created since is not in them yet
type Fresh = { role: ApiGroup["role"] } | undefined;

function toApiGroup(actor: Actor, row: GroupRow, fresh?: Fresh): ApiGroup {
  const claim = actor.claims.groups.find((g) => g.id === row.id);
  // Claims carry the servers the actor may reach, which a restricted token narrows further
  const allowed =
    claim && !seesAllGroups(actor)
      ? new Set(claim.servers.map((s) => s.id))
      : null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    public: row.public,
    shareRecords: row.shareRecords,
    memberCount: row._count.groupMembers,
    role: fresh ? fresh.role : (claim?.role ?? null),
    canAdminister: !!fresh || actorHasPermission(actor, GROUP_EDIT, row.id),
    servers: row.groupServers
      .map((gs) => gs.server)
      .filter((server) => !allowed || allowed.has(server.id)),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listGroupsAs(
  actor: Actor,
  options: { q?: string; limit: number },
): Promise<ApiGroup[]> {
  const rows = await getClient().groups.findMany({
    where: {
      deletedAt: null,
      ...(!seesAllGroups(actor) && {
        id: { in: actor.claims.groups.map((g) => g.id) },
      }),
      ...(options.q && { name: { contains: options.q } }),
    },
    select: groupSelect,
    orderBy: { name: "asc" },
    take: options.limit,
  });
  return rows.map((row) => toApiGroup(actor, row));
}

// Groups the actor cannot see answer like groups that do not exist
export async function getGroupAs(
  actor: Actor,
  groupId: string,
  fresh?: Fresh,
): Promise<ApiGroup> {
  const visible =
    !!fresh ||
    seesAllGroups(actor) ||
    actor.claims.groups.some((g) => g.id === groupId);
  const row = visible
    ? await getClient().groups.findFirst({
        where: { id: groupId, deletedAt: null },
        select: groupSelect,
      })
    : null;
  if (!row) throw new ServerError("Group not found", "NotFound");
  return toApiGroup(actor, row, fresh);
}

async function requireLiveGroup(groupId: string): Promise<void> {
  const group = await getClient().groups.findFirst({
    where: { id: groupId, deletedAt: null },
    select: { id: true },
  });
  if (!group) throw new ServerError("Group not found", "NotFound");
}

export async function getGroupMembersAs(
  actor: Actor,
  groupId: string,
): Promise<ApiMember[]> {
  requirePermission(actor, GROUP_MEMBERS_READ, groupId);
  await requireLiveGroup(groupId);
  const rows = await getClient().groupMember.findMany({
    where: { groupId, user: { deletedAt: null } },
    select: {
      role: true,
      user: { select: { id: true, login: true, nickName: true } },
    },
    orderBy: { user: { nickName: "asc" } },
  });
  return rows.map(({ role, user }) => ({
    userId: user.id,
    login: user.login,
    nickName: user.nickName,
    role,
  }));
}

export async function getServerMembersAs(
  actor: Actor,
  serverId: string,
): Promise<ApiMember[]> {
  requirePermission(actor, SERVER_MEMBERS, serverId);
  const server = await getClient().servers.findFirst({
    where: { id: serverId, deletedAt: null },
    select: { id: true },
  });
  if (!server) throw new ServerError("Server not found", "NotFound");
  const rows = await getClient().userServers.findMany({
    where: { serverId, user: { deletedAt: null } },
    select: {
      role: true,
      user: { select: { id: true, login: true, nickName: true } },
    },
    orderBy: { user: { nickName: "asc" } },
  });
  return rows.map(({ role, user }) => ({
    userId: user.id,
    login: user.login,
    nickName: user.nickName,
    role,
  }));
}
