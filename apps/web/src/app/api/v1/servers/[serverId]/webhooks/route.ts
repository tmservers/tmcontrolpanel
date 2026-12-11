import { publicApiRoute } from "@/lib/public-api/route";
import {
  createWebhook,
  listWebhooks,
  serverTarget,
} from "@/lib/public-api/webhooks";
import {
  createServerWebhook,
  listServerWebhooks,
} from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listServerWebhooks,
  async ({ actor, params }) =>
    listWebhooks(actor, serverTarget(params.serverId)),
);

export const POST = publicApiRoute(
  createServerWebhook,
  async ({ principal, params, body }) =>
    createWebhook(principal, serverTarget(params.serverId), body),
);
