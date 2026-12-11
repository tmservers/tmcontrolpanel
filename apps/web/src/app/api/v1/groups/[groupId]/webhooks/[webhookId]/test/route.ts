import { publicApiRoute } from "@/lib/public-api/route";
import { groupTarget, testWebhook } from "@/lib/public-api/webhooks";
import { testGroupWebhook } from "@tmcontrolpanel/shared/public-api";

export const POST = publicApiRoute(
  testGroupWebhook,
  async ({ principal, actor, params }) =>
    testWebhook(
      actor,
      groupTarget(principal, params.groupId),
      params.webhookId,
    ),
);
