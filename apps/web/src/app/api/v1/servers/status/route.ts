import { hasApiKeyScope } from "@/lib/api-keys/authenticate";
import { publicApiRoute } from "@/lib/public-api/route";
import { getServerStatusAs } from "@/services/server-status";
import { ServerError } from "@/types/responses";
import { listServerStatuses } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listServerStatuses,
  async ({ principal, actor, query }) => {
    const reachable = principal.servers.map((server) => server.id);
    const ids = query.ids ?? reachable;
    const denied = ids.find((id) => !reachable.includes(id));
    if (denied) {
      throw new ServerError(
        `This key cannot reach server ${denied}`,
        "Unauthorized",
      );
    }
    const joinLink = hasApiKeyScope(principal, "settings:read");
    return {
      data: await Promise.all(
        ids.map((id) => getServerStatusAs(actor, id, { joinLink })),
      ),
    };
  },
);
