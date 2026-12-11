import { hasApiKeyScope } from "@/lib/api-keys/authenticate";
import { publicApiRoute } from "@/lib/public-api/route";
import { getServerStatusAs } from "@/services/server-status";
import { getServerStatus } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  getServerStatus,
  async ({ principal, actor, params }) => ({
    data: await getServerStatusAs(actor, params.serverId, {
      // The link carries the server password, so it follows the settings:read scope
      joinLink: hasApiKeyScope(principal, "settings:read"),
    }),
  }),
);
