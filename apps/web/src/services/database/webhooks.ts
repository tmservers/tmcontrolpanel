import { doServerActionWithAuth } from "@/lib/actions";
import { type Actor, actorFromSession } from "@/lib/actor";
import {
  canManageApiKeysFor,
  type ResourceTarget,
} from "@/lib/api-keys/authenticate";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import { decryptServerPassword } from "@/lib/server-credentials";
import { ServerError, ServerResponse } from "@/types/responses";
import { Prisma } from "@tmcontrolpanel/db";
import {
  parseWebhookEvents,
  type WebhookEventType,
  type WebhookType,
} from "@tmcontrolpanel/shared";
import "server-only";

export const webhookRowSelect = Prisma.validator<Prisma.WebhooksSelect>()({
  id: true,
  name: true,
  type: true,
  url: true,
  secret: true,
  events: true,
  enabled: true,
  serverId: true,
  groupId: true,
  clientId: true,
  createdAt: true,
  server: { select: { id: true, name: true } },
  group: { select: { id: true, name: true } },
  createdBy: { select: { id: true, login: true, nickName: true } },
  deliveries: {
    orderBy: { createdAt: "desc" },
    take: 1,
    select: { status: true, createdAt: true },
  },
});

type WebhookRecord = Prisma.WebhooksGetPayload<{
  select: typeof webhookRowSelect;
}>;

// A webhook as the panel shows it; the full URL and the secret never leave the server
export interface WebhookRow {
  id: string;
  name: string;
  type: WebhookType;
  // Scheme and host only; the path often holds a token (Discord does)
  urlPreview: string;
  hasSecret: boolean;
  events: WebhookEventType[];
  enabled: boolean;
  target: { type: "server" | "group"; id: string; name: string };
  createdBy: { id: string; login: string; nickName: string } | null;
  // OAuth client that manages it through the public API
  clientId: string | null;
  createdAt: Date;
  lastDelivery: { status: string; createdAt: Date } | null;
}

export interface WebhookDeliveryRow {
  id: string;
  event: string;
  status: string;
  attempts: number;
  responseStatus: number | null;
  error: string | null;
  durationMs: number | null;
  nextAttemptAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  server: { id: string; name: string };
}

export function previewWebhookUrl(stored: string): string {
  try {
    const url = new URL(decryptServerPassword(stored));
    return `${url.protocol}//${url.host}/…`;
  } catch {
    return "(unreadable, check SECRETS_KEY)";
  }
}

export function toWebhookRow(hook: WebhookRecord): WebhookRow {
  const target = hook.group
    ? { type: "group" as const, id: hook.group.id, name: hook.group.name }
    : {
        type: "server" as const,
        id: hook.server?.id ?? hook.serverId ?? "",
        name: hook.server?.name ?? "",
      };
  return {
    id: hook.id,
    name: hook.name,
    type: hook.type === "discord" ? "discord" : "generic",
    urlPreview: previewWebhookUrl(hook.url),
    hasSecret: !!hook.secret,
    events: parseWebhookEvents(hook.events),
    enabled: hook.enabled,
    target,
    createdBy: hook.createdBy,
    clientId: hook.clientId,
    createdAt: hook.createdAt,
    lastDelivery: hook.deliveries[0] ?? null,
  };
}

const newestFirst = [{ createdAt: "desc" as const }, { id: "asc" as const }];

// A server's own webhooks, and the group webhooks that also fire for it, for its admins
export async function getServerWebhooks(
  serverId: string,
): Promise<ServerResponse<{ own: WebhookRow[]; viaGroups: WebhookRow[] }>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(
    [`servers:${serverId}:admin`, `group:servers:${serverId}:admin`],
    async () => {
      const db = getClient();
      const [own, viaGroups] = await Promise.all([
        db.webhooks.findMany({
          where: { serverId, deletedAt: null },
          select: webhookRowSelect,
          orderBy: newestFirst,
        }),
        db.webhooks.findMany({
          where: {
            deletedAt: null,
            group: { deletedAt: null, groupServers: { some: { serverId } } },
          },
          select: webhookRowSelect,
          orderBy: newestFirst,
        }),
      ]);
      return {
        own: own.map(toWebhookRow),
        viaGroups: viaGroups.map(toWebhookRow),
      };
    },
  );
}

export async function getGroupWebhooks(
  groupId: string,
): Promise<ServerResponse<WebhookRow[]>> {
  assertResourceId(groupId);
  return doServerActionWithAuth([`groups:${groupId}:admin`], async () => {
    const hooks = await getClient().webhooks.findMany({
      where: { groupId, deletedAt: null },
      select: webhookRowSelect,
      orderBy: newestFirst,
    });
    return hooks.map(toWebhookRow);
  });
}

// Where a webhook row is stored, for the target's own webhooks only
const targetWhere = (target: ResourceTarget) =>
  target.type === "server"
    ? { serverId: target.serverId }
    : { groupId: target.groupId };

function requireManage(actor: Actor, target: ResourceTarget): void {
  if (!canManageApiKeysFor(actor, target)) {
    throw new ServerError("Unauthorized", "Unauthorized");
  }
}

// A server's or group's own webhooks, for an actor that manages it (public API)
export async function getWebhooksAs(
  actor: Actor,
  target: ResourceTarget,
): Promise<WebhookRow[]> {
  requireManage(actor, target);
  const hooks = await getClient().webhooks.findMany({
    where: { ...targetWhere(target), deletedAt: null },
    select: webhookRowSelect,
    orderBy: newestFirst,
  });
  return hooks.map(toWebhookRow);
}

// One webhook, only when it belongs to the given server or group
export async function getWebhookAs(
  actor: Actor,
  target: ResourceTarget,
  webhookId: string,
): Promise<WebhookRow> {
  assertResourceId(webhookId);
  requireManage(actor, target);
  const hook = await getClient().webhooks.findFirst({
    where: { id: webhookId, ...targetWhere(target), deletedAt: null },
    select: webhookRowSelect,
  });
  if (!hook) throw new ServerError("Webhook not found", "NotFound");
  return toWebhookRow(hook);
}

const DELIVERY_LOG_LIMIT = 50;

// The latest deliveries of one webhook, for admins of its server or group
export async function getWebhookDeliveries(
  webhookId: string,
): Promise<ServerResponse<WebhookDeliveryRow[]>> {
  assertResourceId(webhookId);
  return doServerActionWithAuth([], async (session) => {
    const db = getClient();
    const hook = await db.webhooks.findFirst({
      where: { id: webhookId, deletedAt: null },
      select: { serverId: true, groupId: true },
    });
    const target = hook?.serverId
      ? { type: "server" as const, serverId: hook.serverId }
      : hook?.groupId
        ? { type: "group" as const, groupId: hook.groupId }
        : null;
    if (!target || !canManageApiKeysFor(actorFromSession(session), target)) {
      throw new ServerError("Webhook not found", "NotFound");
    }
    return db.webhookDeliveries.findMany({
      where: { webhookId },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: DELIVERY_LOG_LIMIT,
      select: {
        id: true,
        event: true,
        status: true,
        attempts: true,
        responseStatus: true,
        error: true,
        durationMs: true,
        nextAttemptAt: true,
        createdAt: true,
        updatedAt: true,
        server: { select: { id: true, name: true } },
      },
    });
  });
}
