import { toApiAuditLog } from "@/lib/public-api/dto";
import { publicApiRoute } from "@/lib/public-api/route";
import { getServerAuditLogsPageAs } from "@/services/database/audit-logs";
import { listAuditLogs } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listAuditLogs,
  async ({ actor, params, query }) => {
    const { logs, total } = await getServerAuditLogsPageAs(
      actor,
      params.serverId,
      {
        actor: query.actor,
        action: query.action,
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
      },
      query.page,
      query.pageSize,
    );
    return {
      data: logs.map(toApiAuditLog),
      pagination: { page: query.page, pageSize: query.pageSize, total },
    };
  },
);
