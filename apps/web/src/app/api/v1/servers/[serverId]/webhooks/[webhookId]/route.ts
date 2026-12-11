import { publicApiRoute } from "@/lib/public-api/route";
import {
  deleteWebhook,
  getWebhook,
  serverTarget,
  updateWebhook,
} from "@/lib/public-api/webhooks";
import {
  deleteServerWebhook,
  getServerWebhook,
  updateServerWebhook,
} from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(getServerWebhook, async ({ actor, params }) =>
  getWebhook(actor, serverTarget(params.serverId), params.webhookId),
);

export const PATCH = publicApiRoute(
  updateServerWebhook,
  async ({ actor, params, body }) =>
    updateWebhook(actor, serverTarget(params.serverId), params.webhookId, body),
);

export const DELETE = publicApiRoute(
  deleteServerWebhook,
  async ({ actor, params }) =>
    deleteWebhook(actor, serverTarget(params.serverId), params.webhookId),
);
