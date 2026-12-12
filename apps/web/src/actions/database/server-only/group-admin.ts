import type { Actor } from "@/lib/actor";
import { actorHasPermission, requirePermission } from "@/lib/actor";
import {
  createGroupInput,
  parseInput,
  updateGroupInput,
} from "@/lib/admin-inputs";
import { getClient } from "@/lib/dbclient";
import { GROUP_EDIT, SERVER_MEMBERS } from "@/services/database/group-members";
import { ServerError } from "@/types/responses";
import { serverPermissions } from "@tmcontrolpanel/shared";
import "server-only";
import { withAudit } from "./audit-logs";
import { publishThemeChange } from "./themes";

// Actor-based group and member writes for the public API, mirroring the panel's group and
// server actions: same permissions, same soft deletes, one audit entry per change

type Role = "Admin" | "Moderator" | "Member";
type MemberTarget = { userId?: string; login?: string };

const SERVER_AUTHORITY = ["servers:edit", ...serverPermissions.admin] as const;

// Linking a server needs authority over that server, not just the group
function requireServerAuthority(actor: Actor, serverIds: string[]) {
  const denied = serverIds.some(
    (id) => !actorHasPermission(actor, SERVER_AUTHORITY, id),
  );
  if (denied) {
    throw new ServerError(
      "You can only add or remove servers you administer",
      "Unauthorized",
    );
  }
}

async function requireLiveServers(serverIds: string[]) {
  const found = await getClient().servers.count({
    where: { id: { in: serverIds }, deletedAt: null },
  });
  if (found !== new Set(serverIds).size) {
    throw new ServerError("Server not found", "NotFound");
  }
}

async function requireLiveGroup(groupId: string) {
  const group = await getClient().groups.findFirst({
    where: { id: groupId, deletedAt: null },
    select: { id: true, theme: true },
  });
  if (!group) throw new ServerError("Group not found", "NotFound");
  return group;
}

async function resolveUser(target: MemberTarget) {
  const user = await getClient().users.findFirst({
    where: {
      deletedAt: null,
      ...(target.userId ? { id: target.userId } : { login: target.login }),
    },
    select: { id: true, login: true, nickName: true },
  });
  if (!user) throw new ServerError("User not found", "NotFound");
  return user;
}

export async function createGroupAs(
  actor: Actor,
  body: {
    name: string;
    description: string;
    public: boolean;
    shareRecords: boolean;
    serverIds: string[];
  },
): Promise<string> {
  requirePermission(actor, ["groups:create"]);
  const { serverIds, ...fields } = body;
  const input = parseInput(createGroupInput, {
    ...fields,
    groupServers: [...new Set(serverIds)].map((serverId) => ({ serverId })),
  });
  const ids = (input.groupServers ?? []).map((gs) => gs.serverId);
  requireServerAuthority(actor, ids);
  await requireLiveServers(ids);

  const group = await withAudit(
    (tx) =>
      tx.groups.create({
        data: {
          name: input.name,
          description: input.description ?? "",
          public: input.public,
          shareRecords: input.shareRecords,
          groupServers: { create: ids.map((serverId) => ({ serverId })) },
          // Without an Admin the group could never be managed by its members
          ...(actor.userId && {
            groupMembers: { create: [{ userId: actor.userId, role: "Admin" }] },
          }),
        },
        select: { id: true },
      }),
    (group) => [actor.userId, group.id, "group.create", input],
  );
  return group.id;
}

export async function updateGroupAs(
  actor: Actor,
  groupId: string,
  body: {
    name?: string;
    description?: string;
    public?: boolean;
    shareRecords?: boolean;
  },
): Promise<void> {
  requirePermission(actor, GROUP_EDIT, groupId);
  const input = parseInput(updateGroupInput, body);
  await requireLiveGroup(groupId);
  await withAudit(
    (tx) =>
      tx.groups.update({
        where: { id: groupId, deletedAt: null },
        data: {
          name: input.name,
          description: input.description,
          public: input.public,
          shareRecords: input.shareRecords,
        },
        select: { id: true },
      }),
    () => [actor.userId, groupId, "group.edit", input],
  );
}

export async function deleteGroupAs(
  actor: Actor,
  groupId: string,
): Promise<void> {
  requirePermission(actor, ["groups:delete", "groups:id:admin"], groupId);
  const group = await requireLiveGroup(groupId);
  const servers = await getClient().groupServers.findMany({
    where: { groupId },
    select: { serverId: true },
  });
  await withAudit(
    (tx) =>
      tx.groups.update({
        where: { id: groupId, deletedAt: null },
        data: { deletedAt: new Date() },
        select: { id: true },
      }),
    () => [actor.userId, groupId, "group.delete"],
  );
  if (group.theme !== null) {
    await publishThemeChange(servers.map((s) => s.serverId));
  }
}

export async function addGroupServerAs(
  actor: Actor,
  groupId: string,
  serverId: string,
): Promise<void> {
  requirePermission(actor, GROUP_EDIT, groupId);
  requireServerAuthority(actor, [serverId]);
  const group = await requireLiveGroup(groupId);
  await requireLiveServers([serverId]);
  const linked = await getClient().groupServers.findUnique({
    where: { groupId_serverId: { groupId, serverId } },
  });
  if (linked) return;
  await withAudit(
    (tx) => tx.groupServers.create({ data: { groupId, serverId } }),
    () => [actor.userId, groupId, "group.servers.add", { serverId }],
  );
  if (group.theme !== null) await publishThemeChange([serverId]);
}

export async function removeGroupServerAs(
  actor: Actor,
  groupId: string,
  serverId: string,
): Promise<void> {
  requirePermission(actor, GROUP_EDIT, groupId);
  requireServerAuthority(actor, [serverId]);
  const group = await requireLiveGroup(groupId);
  await withAudit(
    async (tx) => {
      const { count } = await tx.groupServers.deleteMany({
        where: { groupId, serverId },
      });
      if (count === 0) {
        throw new ServerError("Server is not in this group", "NotFound");
      }
      return count;
    },
    () => [actor.userId, groupId, "group.servers.remove", { serverId }],
  );
  if (group.theme !== null) await publishThemeChange([serverId]);
}

const toMember = (
  user: { id: string; login: string; nickName: string },
  role: Role,
) => ({ userId: user.id, login: user.login, nickName: user.nickName, role });

export async function addGroupMemberAs(
  actor: Actor,
  groupId: string,
  target: MemberTarget,
  role: Role,
) {
  requirePermission(actor, GROUP_EDIT, groupId);
  await requireLiveGroup(groupId);
  const user = await resolveUser(target);
  await withAudit(
    async (tx) => {
      const existing = await tx.groupMember.findUnique({
        where: { userId_groupId: { userId: user.id, groupId } },
      });
      if (existing) {
        throw new ServerError("User is already a member", "AlreadyMember");
      }
      return tx.groupMember.create({
        data: { userId: user.id, groupId, role },
      });
    },
    () => [
      actor.userId,
      groupId,
      "group.members.add",
      { userId: user.id, login: user.login, role },
    ],
  );
  return toMember(user, role);
}

// The last Admin keeps the group manageable; checked inside the write so concurrent calls agree
async function requireOtherAdmin(
  tx: Parameters<Parameters<typeof withAudit>[0]>[0],
  groupId: string,
  userId: string,
) {
  const others = await tx.groupMember.count({
    where: {
      groupId,
      role: "Admin",
      userId: { not: userId },
      user: { deletedAt: null },
    },
  });
  if (others === 0) {
    throw new ServerError("A group needs at least one Admin", "LastAdmin");
  }
}

export async function updateGroupMemberAs(
  actor: Actor,
  groupId: string,
  userId: string,
  role: Role,
) {
  requirePermission(actor, GROUP_EDIT, groupId);
  await requireLiveGroup(groupId);
  const member = await withAudit(
    async (tx) => {
      const current = await tx.groupMember.findUnique({
        where: { userId_groupId: { userId, groupId } },
        select: {
          role: true,
          user: {
            select: { id: true, login: true, nickName: true, deletedAt: true },
          },
        },
      });
      if (!current || current.user.deletedAt) {
        throw new ServerError("Member not found", "NotFound");
      }
      if (current.role === "Admin" && role !== "Admin") {
        await requireOtherAdmin(tx, groupId, userId);
      }
      await tx.groupMember.update({
        where: { userId_groupId: { userId, groupId } },
        data: { role },
      });
      return { user: current.user, from: current.role };
    },
    ({ from }) => [
      actor.userId,
      groupId,
      "group.members.role",
      { userId, from, to: role },
    ],
  );
  return toMember(member.user, role);
}

export async function removeGroupMemberAs(
  actor: Actor,
  groupId: string,
  userId: string,
): Promise<void> {
  requirePermission(actor, GROUP_EDIT, groupId);
  await requireLiveGroup(groupId);
  await withAudit(
    async (tx) => {
      const current = await tx.groupMember.findUnique({
        where: { userId_groupId: { userId, groupId } },
        select: { role: true },
      });
      if (!current) throw new ServerError("Member not found", "NotFound");
      if (current.role === "Admin")
        await requireOtherAdmin(tx, groupId, userId);
      await tx.groupMember.delete({
        where: { userId_groupId: { userId, groupId } },
      });
      return current;
    },
    ({ role }) => [
      actor.userId,
      groupId,
      "group.members.remove",
      { userId, role },
    ],
  );
}

async function requireLiveServer(serverId: string) {
  const server = await getClient().servers.findFirst({
    where: { id: serverId, deletedAt: null },
    select: { id: true },
  });
  if (!server) throw new ServerError("Server not found", "NotFound");
}

export async function addServerMemberAs(
  actor: Actor,
  serverId: string,
  target: MemberTarget,
  role: Role,
) {
  requirePermission(actor, SERVER_MEMBERS, serverId);
  await requireLiveServer(serverId);
  const user = await resolveUser(target);
  await withAudit(
    async (tx) => {
      const existing = await tx.userServers.findUnique({
        where: { userId_serverId: { userId: user.id, serverId } },
      });
      if (existing) {
        throw new ServerError("User is already a member", "AlreadyMember");
      }
      return tx.userServers.create({
        data: { userId: user.id, serverId, role },
      });
    },
    () => [
      actor.userId,
      serverId,
      "server.members.add",
      { userId: user.id, login: user.login, role },
    ],
  );
  return toMember(user, role);
}

export async function updateServerMemberAs(
  actor: Actor,
  serverId: string,
  userId: string,
  role: Role,
) {
  requirePermission(actor, SERVER_MEMBERS, serverId);
  await requireLiveServer(serverId);
  const member = await withAudit(
    async (tx) => {
      const current = await tx.userServers.findUnique({
        where: { userId_serverId: { userId, serverId } },
        select: {
          role: true,
          user: {
            select: { id: true, login: true, nickName: true, deletedAt: true },
          },
        },
      });
      if (!current || current.user.deletedAt) {
        throw new ServerError("Member not found", "NotFound");
      }
      await tx.userServers.update({
        where: { userId_serverId: { userId, serverId } },
        data: { role },
      });
      return { user: current.user, from: current.role };
    },
    ({ from }) => [
      actor.userId,
      serverId,
      "server.members.role",
      { userId, from, to: role },
    ],
  );
  return toMember(member.user, role);
}

export async function removeServerMemberAs(
  actor: Actor,
  serverId: string,
  userId: string,
): Promise<void> {
  requirePermission(actor, SERVER_MEMBERS, serverId);
  await requireLiveServer(serverId);
  await withAudit(
    async (tx) => {
      const current = await tx.userServers.findUnique({
        where: { userId_serverId: { userId, serverId } },
        select: { role: true },
      });
      if (!current) throw new ServerError("Member not found", "NotFound");
      await tx.userServers.delete({
        where: { userId_serverId: { userId, serverId } },
      });
      return current;
    },
    ({ role }) => [
      actor.userId,
      serverId,
      "server.members.remove",
      { userId, role },
    ],
  );
}
