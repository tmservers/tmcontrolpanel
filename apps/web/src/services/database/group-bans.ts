import { doServerActionWithAuth } from "@/lib/actions";
import { type Actor, requirePermission } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import {
  PaginationResponse,
  ServerError,
  ServerResponse,
} from "@/types/responses";
import { PaginationState } from "@tanstack/react-table";
import { Prisma } from "@tmcontrolpanel/db";
import type { ApiGroupBan } from "@tmcontrolpanel/shared/public-api";
import "server-only";

// Group admins and moderators manage the group's bans; panel admins pass every check
export const groupBanRoles = (groupId: string) => [
  `groups:${groupId}:admin`,
  `groups:${groupId}:moderator`,
];

export const groupBanSelect = {
  id: true,
  login: true,
  nickName: true,
  reason: true,
  expiresAt: true,
  createdAt: true,
  bannedBy: { select: { id: true, login: true, nickName: true } },
} satisfies Prisma.GroupBansSelect;

export type GroupBan = Prisma.GroupBansGetPayload<{
  select: typeof groupBanSelect;
}>;

// Shared format for import and export
export interface GroupBanListFile {
  version: 1;
  bans: {
    login: string;
    nickName: string;
    reason: string;
    expiresAt: string | null;
  }[];
}

const SORTABLE = new Set(["createdAt", "login", "nickName", "expiresAt"]);

export async function getGroupBansPaginated(
  pagination: PaginationState,
  sorting: { field: string; order: "asc" | "desc" },
  filter: string,
  groupId: string,
): Promise<ServerResponse<PaginationResponse<GroupBan>>> {
  // An empty ID would turn the roles into "any group" permissions
  assertResourceId(groupId);
  return doServerActionWithAuth(groupBanRoles(groupId), async () => {
    const db = getClient();
    const where: Prisma.GroupBansWhereInput = {
      groupId,
      group: { deletedAt: null },
    };
    if (filter) {
      where.OR = [
        { login: { contains: filter } },
        { nickName: { contains: filter } },
        { reason: { contains: filter } },
      ];
    }
    const field = SORTABLE.has(sorting.field) ? sorting.field : "createdAt";
    const [totalCount, data] = await Promise.all([
      db.groupBans.count({ where }),
      db.groupBans.findMany({
        where,
        select: groupBanSelect,
        skip: pagination.pageIndex * pagination.pageSize,
        take: pagination.pageSize,
        orderBy: [{ [field]: sorting.order }, { id: sorting.order }],
      }),
    ]);
    return { data, totalCount };
  });
}

// Active bans only; expired ones are not worth sharing
export async function exportGroupBans(
  groupId: string,
): Promise<ServerResponse<GroupBanListFile>> {
  assertResourceId(groupId);
  return doServerActionWithAuth(groupBanRoles(groupId), async () => {
    const rows = await getClient().groupBans.findMany({
      where: {
        groupId,
        group: { deletedAt: null },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: { login: true, nickName: true, reason: true, expiresAt: true },
      orderBy: { createdAt: "asc" },
    });
    return {
      version: 1 as const,
      bans: rows.map((row) => ({
        ...row,
        expiresAt: row.expiresAt?.toISOString() ?? null,
      })),
    };
  });
}

// Same readers as the panel's ban dialog; returns the ban list for the public API
export async function listGroupBansAs(
  actor: Actor,
  groupId: string,
  options: { q?: string; page: number; pageSize: number },
): Promise<{ data: ApiGroupBan[]; total: number }> {
  requirePermission(actor, ["groups:id:admin", "groups:id:moderator"], groupId);
  const db = getClient();
  const group = await db.groups.findFirst({
    where: { id: groupId, deletedAt: null },
    select: { id: true },
  });
  if (!group) throw new ServerError("Group not found", "NotFound");
  const where: Prisma.GroupBansWhereInput = { groupId };
  if (options.q) {
    where.OR = [
      { login: { contains: options.q } },
      { nickName: { contains: options.q } },
      { reason: { contains: options.q } },
    ];
  }
  const [total, rows] = await Promise.all([
    db.groupBans.count({ where }),
    db.groupBans.findMany({
      where,
      select: groupBanSelect,
      skip: (options.page - 1) * options.pageSize,
      take: options.pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
  ]);
  return { data: rows.map(toApiGroupBan), total };
}

export function toApiGroupBan(row: GroupBan): ApiGroupBan {
  return {
    id: row.id,
    login: row.login,
    nickName: row.nickName,
    reason: row.reason,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    bannedBy: row.bannedBy,
  };
}
