import { apiRoute } from "@/lib/api-route";
import { getGroupWebhooks } from "@/services/database/webhooks";

export const GET = apiRoute<{ groupId: string }>(({ params }) =>
  getGroupWebhooks(params.groupId),
);
