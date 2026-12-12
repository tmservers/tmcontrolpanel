import { toApiAuditLogEntry } from "@/lib/public-api/dto";
import { publicApiRoute } from "@/lib/public-api/route";
import { getAuditLogsFeedAs } from "@/services/database/audit-logs";
import { listAllAuditLogs } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listAllAuditLogs,
  async ({ actor, query }) => {
    const { logs, nextCursor } = await getAuditLogsFeedAs(
      actor,
      {
        server: query.server,
        group: query.group,
        actor: query.actor,
        action: query.action,
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
      },
      query.cursor,
      query.limit,
    );
    return { data: logs.map(toApiAuditLogEntry), nextCursor };
  },
);
