import { adminAuditScope } from "@/actions/database/server-only/audit-scope";
import { doServerActionWithAuth } from "@/lib/actions";
import { type Actor, requirePermission } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { PaginationResponse, ServerResponse } from "@/types/responses";
import { PaginationState } from "@tanstack/react-table";
import { Prisma } from "@tmcontrolpanel/db";
import { serverPermissions } from "@tmcontrolpanel/shared";
import "server-only";

const auditLogsUsersSchema = Prisma.validator<Prisma.AuditLogsInclude>()({
  user: { select: { id: true, login: true, nickName: true } },
});

export type AuditLogsWithUsers = Prisma.AuditLogsGetPayload<{
  include: typeof auditLogsUsersSchema;
}>;

export async function getAuditLogsPaginated(
  pagination: PaginationState,
  sorting: { field: string; order: "asc" | "desc" },
  filter?: string,
): Promise<ServerResponse<PaginationResponse<AuditLogsWithUsers>>> {
  return doServerActionWithAuth(
    [
      "audit-logs:view",
      "servers::admin",
      "groups::admin",
      "group:servers::admin",
      "hetzner::admin",
    ],
    async (session) => {
      const db = getClient();

      const where: Prisma.AuditLogsWhereInput = {
        deletedAt: null,
      };

      if (filter) {
        where.AND = [
          {
            OR: [
              { action: { contains: filter } },
              { targetId: { contains: filter } },
              { user: { nickName: { contains: filter } } },
            ],
          },
        ];
      }

      if (
        !session.user.admin &&
        !session.user.permissions.includes("audit-logs:view")
      ) {
        const scope = adminAuditScope(session);
        if (!scope) {
          return {
            data: [],
            totalCount: 0,
          };
        }

        where.AND = [
          ...((where.AND as Prisma.AuditLogsWhereInput[]) ?? []),
          scope,
        ];
      }

      const totalCount = await db.auditLogs.count({
        where,
      });

      const auditLogs = await db.auditLogs.findMany({
        where,
        skip: pagination.pageIndex * pagination.pageSize,
        take: pagination.pageSize,
        orderBy: {
          [sorting.field]: sorting.order.toLowerCase(),
        },
        include: auditLogsUsersSchema,
      });

      return {
        data: auditLogs,
        totalCount,
      };
    },
  );
}

// Same rule as the panel's audit views: global viewers, or admins of this server
export const serverAuditPermissions = [
  "audit-logs:view",
  ...serverPermissions.admin,
] as const;

export interface ServerAuditFilter {
  actor?: string;
  // Exact action, or a family when it ends in ".*"
  action?: string;
  from?: Date;
  to?: Date;
}

const serverAuditSelect = {
  id: true,
  action: true,
  details: true,
  error: true,
  createdAt: true,
  user: { select: { login: true, nickName: true } },
  apiKey: { select: { name: true } },
} satisfies Prisma.AuditLogsSelect;

export type ServerAuditLog = Prisma.AuditLogsGetPayload<{
  select: typeof serverAuditSelect;
}>;

// A server's audit entries, newest first, for an actor; page is 1-based. Details are not redacted here.
export async function getServerAuditLogsPageAs(
  actor: Actor,
  serverId: string,
  filter: ServerAuditFilter,
  page: number,
  pageSize: number,
): Promise<{ logs: ServerAuditLog[]; total: number }> {
  requirePermission(actor, serverAuditPermissions, serverId);

  const where: Prisma.AuditLogsWhereInput = {
    deletedAt: null,
    targetType: "server",
    targetId: serverId,
    ...(filter.actor && { user: { login: filter.actor } }),
    ...(filter.action &&
      (filter.action.endsWith(".*")
        ? { action: { startsWith: filter.action.slice(0, -1) } }
        : { action: filter.action })),
    ...((filter.from || filter.to) && {
      createdAt: {
        ...(filter.from && { gte: filter.from }),
        ...(filter.to && { lt: filter.to }),
      },
    }),
  };

  const db = getClient();
  const [logs, total] = await Promise.all([
    db.auditLogs.findMany({
      where,
      select: serverAuditSelect,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.auditLogs.count({ where }),
  ]);
  return { logs, total };
}
