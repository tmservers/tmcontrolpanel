import { publicApiRoute } from "@/lib/public-api/route";
import {
  deleteWebhook,
  getWebhook,
  groupTarget,
  updateWebhook,
} from "@/lib/public-api/webhooks";
import {
  deleteGroupWebhook,
  getGroupWebhook,
  updateGroupWebhook,
} from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  getGroupWebhook,
  async ({ principal, actor, params }) =>
    getWebhook(actor, groupTarget(principal, params.groupId), params.webhookId),
);

export const PATCH = publicApiRoute(
  updateGroupWebhook,
  async ({ principal, actor, params, body }) =>
    updateWebhook(
      actor,
      groupTarget(principal, params.groupId),
      params.webhookId,
      body,
    ),
);

export const DELETE = publicApiRoute(
  deleteGroupWebhook,
  async ({ principal, actor, params }) =>
    deleteWebhook(
      actor,
      groupTarget(principal, params.groupId),
      params.webhookId,
    ),
);
