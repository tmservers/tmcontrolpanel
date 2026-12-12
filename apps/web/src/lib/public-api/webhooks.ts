import {
  createWebhookAs,
  deleteWebhookAs,
  rotateWebhookSecretAs,
  testWebhookAs,
  updateWebhookAs,
} from "@/actions/database/server-only/webhooks";
import type { Actor } from "@/lib/actor";
import type {
  ApiKeyPrincipal,
  ResourceTarget,
} from "@/lib/api-keys/authenticate";
import {
  getWebhookAs,
  getWebhooksAs,
  type WebhookRow,
} from "@/services/database/webhooks";
import { ServerError } from "@/types/responses";
import type { WebhookEventType, WebhookType } from "@tmcontrolpanel/shared";
import type { ApiWebhook } from "@tmcontrolpanel/shared/public-api";
import "server-only";

// Shared by the server and group webhook routes of the public API

export function toApiWebhook(row: WebhookRow): ApiWebhook {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    url: row.urlPreview,
    hasSecret: row.hasSecret,
    events: row.events,
    enabled: row.enabled,
    target: row.target,
    clientId: row.clientId,
    createdAt: row.createdAt.toISOString(),
    lastDelivery: row.lastDelivery && {
      status: row.lastDelivery.status,
      createdAt: row.lastDelivery.createdAt.toISOString(),
    },
  };
}

// OAuth user tokens carry the client they were issued to; API keys have none
export function principalClientId(principal: ApiKeyPrincipal): string | null {
  return principal.clientId || null;
}

// Group webhooks are group management: only keys issued for that very group qualify,
// never a server key or another group's key. User tokens are checked as group admins by the service.
export function groupTarget(
  principal: ApiKeyPrincipal,
  groupId: string,
): ResourceTarget {
  if (principal.target.type === "user") return { type: "group", groupId };
  if (
    principal.target.type !== "group" ||
    principal.target.groupId !== groupId
  ) {
    throw new ServerError("This key cannot reach this group", "Unauthorized");
  }
  return principal.target;
}

export const serverTarget = (serverId: string): ResourceTarget => ({
  type: "server",
  serverId,
});

export async function listWebhooks(actor: Actor, target: ResourceTarget) {
  const rows = await getWebhooksAs(actor, target);
  return { data: rows.map(toApiWebhook) };
}

export async function getWebhook(
  actor: Actor,
  target: ResourceTarget,
  webhookId: string,
) {
  return { data: toApiWebhook(await getWebhookAs(actor, target, webhookId)) };
}

export async function createWebhook(
  principal: ApiKeyPrincipal,
  target: ResourceTarget,
  body: { name: string; type: WebhookType; url: string; events: string[] },
) {
  const { webhook, secret } = await createWebhookAs(
    principal.actor,
    { target, ...body, events: body.events as WebhookEventType[] },
    {
      clientId: principalClientId(principal),
      grantId: principal.grantId ?? null,
    },
  );
  return { data: { ...toApiWebhook(webhook), secret } };
}

// PATCH semantics on top of the panel's full update: absent fields keep their value
export async function updateWebhook(
  actor: Actor,
  target: ResourceTarget,
  webhookId: string,
  body: {
    name?: string;
    url?: string;
    events?: string[];
    enabled?: boolean;
  },
) {
  const current = await getWebhookAs(actor, target, webhookId);
  const updated = await updateWebhookAs(
    actor,
    webhookId,
    {
      name: body.name ?? current.name,
      url: body.url ?? "",
      events: (body.events as WebhookEventType[] | undefined) ?? current.events,
      enabled: body.enabled ?? current.enabled,
    },
    target,
  );
  return { data: toApiWebhook(updated) };
}

export async function deleteWebhook(
  actor: Actor,
  target: ResourceTarget,
  webhookId: string,
) {
  await deleteWebhookAs(actor, webhookId, target);
}

export async function rotateWebhookSecret(
  actor: Actor,
  target: ResourceTarget,
  webhookId: string,
) {
  return { data: await rotateWebhookSecretAs(actor, webhookId, target) };
}

export async function testWebhook(
  actor: Actor,
  target: ResourceTarget,
  webhookId: string,
) {
  return { data: await testWebhookAs(actor, webhookId, target) };
}
