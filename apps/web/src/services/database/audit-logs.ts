import {
  adminAuditScope,
  auditScopeForClaims,
} from "@/actions/database/server-only/audit-scope";
import { doServerActionWithAuth } from "@/lib/actions";
import { type Actor, requirePermission } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import {
  PaginationResponse,
  ServerError,
  ServerResponse,
} from "@/types/responses";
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

export interface AuditFeedFilter extends ServerAuditFilter {
  server?: string;
  group?: string;
}

const auditEntrySelect = {
  ...serverAuditSelect,
  targetType: true,
  targetId: true,
} satisfies Prisma.AuditLogsSelect;

export type AuditEntry = Prisma.AuditLogsGetPayload<{
  select: typeof auditEntrySelect;
}>;

// Position after the last entry of a page; createdAt is in ms, which the column stores
function encodeCursor(entry: { createdAt: Date; id: string }): string {
  return Buffer.from(`${entry.createdAt.getTime()}|${entry.id}`).toString(
    "base64url",
  );
}

function decodeCursor(cursor: string): { createdAt: Date; id: string } {
  const [time, ...rest] = Buffer.from(cursor, "base64url")
    .toString("utf8")
    .split("|");
  const createdAt = new Date(Number(time));
  const id = rest.join("|");
  if (!/^\d+$/.test(time ?? "") || Number.isNaN(createdAt.getTime()) || !id) {
    throw new ServerError("Invalid cursor", "BadRequest");
  }
  return { createdAt, id };
}

// Entries the actor sees under Admin -> Audit logs, newest first, paged by cursor. Details are not redacted here.
export async function getAuditLogsFeedAs(
  actor: Actor,
  filter: AuditFeedFilter,
  cursor: string | undefined,
  limit: number,
): Promise<{ logs: AuditEntry[]; nextCursor: string | null }> {
  const { claims } = actor;
  const and: Prisma.AuditLogsWhereInput[] = [{ deletedAt: null }];

  // Same rule as getAuditLogsPaginated
  if (!claims.admin && !claims.permissions.includes("audit-logs:view")) {
    const scope = auditScopeForClaims(claims);
    if (!scope) return { logs: [], nextCursor: null };
    and.push(scope);
  }

  if (filter.server) {
    and.push({ targetType: "server", targetId: filter.server });
  }
  if (filter.group) {
    and.push({ targetType: "group", targetId: filter.group });
  }
  if (filter.actor) {
    and.push({
      user: { OR: [{ id: filter.actor }, { login: filter.actor }] },
    });
  }
  if (filter.action) {
    and.push(
      filter.action.endsWith(".*")
        ? { action: { startsWith: filter.action.slice(0, -1) } }
        : { action: filter.action },
    );
  }
  if (filter.from || filter.to) {
    and.push({
      createdAt: {
        ...(filter.from && { gte: filter.from }),
        ...(filter.to && { lt: filter.to }),
      },
    });
  }
  if (cursor) {
    const at = decodeCursor(cursor);
    and.push({
      OR: [
        { createdAt: { lt: at.createdAt } },
        { createdAt: at.createdAt, id: { gt: at.id } },
      ],
    });
  }

  const rows = await getClient().auditLogs.findMany({
    where: { AND: and },
    select: auditEntrySelect,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: limit + 1,
  });
  const logs = rows.slice(0, limit);
  return {
    logs,
    nextCursor:
      rows.length > limit ? encodeCursor(logs[logs.length - 1]) : null,
  };
}
