import { publicApiRoute } from "@/lib/public-api/route";
import { rotateWebhookSecret, serverTarget } from "@/lib/public-api/webhooks";
import { rotateServerWebhookSecret } from "@tmcontrolpanel/shared/public-api";

export const POST = publicApiRoute(
  rotateServerWebhookSecret,
  async ({ actor, params }) =>
    rotateWebhookSecret(actor, serverTarget(params.serverId), params.webhookId),
);
