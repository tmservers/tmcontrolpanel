import { publicApiRoute } from "@/lib/public-api/route";
import { groupTarget, rotateWebhookSecret } from "@/lib/public-api/webhooks";
import { rotateGroupWebhookSecret } from "@tmcontrolpanel/shared/public-api";

export const POST = publicApiRoute(
  rotateGroupWebhookSecret,
  async ({ principal, actor, params }) =>
    rotateWebhookSecret(
      actor,
      groupTarget(principal, params.groupId),
      params.webhookId,
    ),
);
