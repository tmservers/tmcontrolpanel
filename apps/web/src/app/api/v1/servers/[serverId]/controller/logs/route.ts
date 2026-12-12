import { getControllerLogsAs } from "@/actions/cloud/server-only/controller-api";
import { publicApiRoute } from "@/lib/public-api/route";
import { getControllerLogs } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  getControllerLogs,
  async ({ actor, params, query }) => ({
    data: await getControllerLogsAs(actor, params.serverId, query.lines),
  }),
);
