import { publicApiRoute } from "@/lib/public-api/route";
import {
  createWebhook,
  groupTarget,
  listWebhooks,
} from "@/lib/public-api/webhooks";
import {
  createGroupWebhook,
  listGroupWebhooks,
} from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listGroupWebhooks,
  async ({ principal, actor, params }) =>
    listWebhooks(actor, groupTarget(principal, params.groupId)),
);

export const POST = publicApiRoute(
  createGroupWebhook,
  async ({ principal, params, body }) =>
    createWebhook(principal, groupTarget(principal, params.groupId), body),
);
