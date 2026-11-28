import { apiRoute } from "@/lib/api-route";
import { getWebhookDeliveries } from "@/services/database/webhooks";

export const GET = apiRoute<{ webhookId: string }>(({ params }) =>
  getWebhookDeliveries(params.webhookId),
);
