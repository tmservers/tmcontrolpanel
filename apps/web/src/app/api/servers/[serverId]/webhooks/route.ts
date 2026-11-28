import { apiRoute } from "@/lib/api-route";
import { getServerWebhooks } from "@/services/database/webhooks";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getServerWebhooks(params.serverId),
);
