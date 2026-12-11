import { publicApiRoute } from "@/lib/public-api/route";
import { serverTarget, testWebhook } from "@/lib/public-api/webhooks";
import { testServerWebhook } from "@tmcontrolpanel/shared/public-api";

export const POST = publicApiRoute(
  testServerWebhook,
  async ({ actor, params }) =>
    testWebhook(actor, serverTarget(params.serverId), params.webhookId),
);
