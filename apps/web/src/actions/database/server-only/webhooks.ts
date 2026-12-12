import type { Actor } from "@/lib/actor";
import {
  type ResourceTarget,
  canManageApiKeysFor,
} from "@/lib/api-keys/authenticate";
import { getClient } from "@/lib/dbclient";
import { gbxService } from "@/lib/gbx-service";
import {
  encryptServerPassword,
  requireServerCredentialsKey,
} from "@/lib/server-credentials";
import {
  type WebhookRow,
  toWebhookRow,
  webhookRowSelect,
} from "@/services/database/webhooks";
import { ServerError } from "@/types/responses";
import {
  WEBHOOK_TYPES,
  type WebhookTestResult,
  webhookEventsSchema,
  webhookUrlProblem,
} from "@tmcontrolpanel/shared";
import { randomBytes } from "node:crypto";
import "server-only";
import { z } from "zod";
import { withAudit } from "./audit-logs";

const resourceId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const hookName = z.string().trim().min(1).max(100);
const hookUrl = z.string().trim().min(1).max(2048);

const targetSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("server"), serverId: resourceId }),
  z.object({ type: z.literal("group"), groupId: resourceId }),
]);

const createSchema = z.object({
  target: targetSchema,
  name: hookName,
  type: z.enum(WEBHOOK_TYPES),
  url: hookUrl,
  events: webhookEventsSchema,
});

const updateSchema = z.object({
  name: hookName,
  // Empty keeps the stored URL, which the panel never sends back to the browser
  url: z.union([z.literal(""), hookUrl]),
  events: webhookEventsSchema,
  enabled: z.boolean(),
});

export type CreateWebhookInput = z.input<typeof createSchema>;
export type UpdateWebhookInput = z.input<typeof updateSchema>;

function parse<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new ServerError(
      parsed.error.issues.map((i) => i.message).join("; "),
      "ValidationError",
    );
  }
  return parsed.data;
}

function checkUrl(url: string, type: "discord" | "generic"): void {
  const problem = webhookUrlProblem(url, type);
  if (problem) throw new ServerError(problem, "ValidationError");
}

const newSecret = () => `whsec_${randomBytes(32).toString("base64url")}`;

const targetId = (target: ResourceTarget) =>
  target.type === "server" ? target.serverId : target.groupId;

const sameTarget = (a: ResourceTarget, b: ResourceTarget) =>
  a.type === b.type && targetId(a) === targetId(b);

// Audit entries land on the server or group the webhook belongs to
const auditAction = (target: ResourceTarget, verb: string) =>
  `${target.type}.webhooks.${verb}`;

// Same rule as API keys: admins of the server or group, and panel admins
function requireManage(actor: Actor, target: ResourceTarget): void {
  if (!canManageApiKeysFor(actor, target)) {
    throw new ServerError("Unauthorized", "Unauthorized");
  }
}

async function requireLiveTarget(target: ResourceTarget): Promise<void> {
  const db = getClient();
  const found =
    target.type === "server"
      ? await db.servers.findFirst({
          where: { id: target.serverId, deletedAt: null },
          select: { id: true },
        })
      : await db.groups.findFirst({
          where: { id: target.groupId, deletedAt: null },
          select: { id: true },
        });
  if (!found) throw new ServerError("Not found", "NotFound");
}

// Loads a webhook and checks the actor manages its server or group; `expected`, when given,
// must be that server or group, so a URL cannot reach another target's webhook
async function findManagedHook(
  actor: Actor,
  id: string,
  expected?: ResourceTarget,
) {
  const hook = await getClient().webhooks.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      name: true,
      type: true,
      serverId: true,
      groupId: true,
      server: { select: { id: true, name: true } },
    },
  });
  const target: ResourceTarget | null = hook?.serverId
    ? { type: "server", serverId: hook.serverId }
    : hook?.groupId
      ? { type: "group", groupId: hook.groupId }
      : null;
  if (
    !hook ||
    !target ||
    (expected && !sameTarget(target, expected)) ||
    !canManageApiKeysFor(actor, target)
  ) {
    throw new ServerError("Webhook not found", "NotFound");
  }
  return { ...hook, target };
}

// Creates a webhook; a generic one gets a signing secret, returned once
export async function createWebhookAs(
  actor: Actor,
  input: CreateWebhookInput,
  options: { clientId?: string | null; grantId?: string | null } = {},
): Promise<{ webhook: WebhookRow; secret: string | null }> {
  const values = parse(createSchema, input);
  const target: ResourceTarget = values.target;
  requireManage(actor, target);
  checkUrl(values.url, values.type);
  await requireLiveTarget(target);
  requireServerCredentialsKey();

  const secret = values.type === "generic" ? newSecret() : null;
  const created = await withAudit(
    (tx) =>
      tx.webhooks.create({
        data: {
          name: values.name,
          type: values.type,
          url: encryptServerPassword(values.url),
          secret: secret ? encryptServerPassword(secret) : null,
          events: values.events,
          serverId: target.type === "server" ? target.serverId : null,
          groupId: target.type === "group" ? target.groupId : null,
          createdById: actor.userId,
          clientId: options.clientId ?? null,
          grantId: options.grantId ?? null,
        },
        select: webhookRowSelect,
      }),
    (hook) => [
      actor.userId,
      targetId(target),
      auditAction(target, "create"),
      {
        id: hook.id,
        name: hook.name,
        type: values.type,
        host: new URL(values.url).host,
        events: values.events,
        ...(options.clientId && { clientId: options.clientId }),
      },
    ],
  );
  return { webhook: toWebhookRow(created), secret };
}

export async function updateWebhookAs(
  actor: Actor,
  id: string,
  input: UpdateWebhookInput,
  expected?: ResourceTarget,
): Promise<WebhookRow> {
  const hookId = parse(resourceId, id);
  const values = parse(updateSchema, input);
  const hook = await findManagedHook(actor, hookId, expected);
  const type = hook.type === "discord" ? "discord" : "generic";
  if (values.url) {
    checkUrl(values.url, type);
    requireServerCredentialsKey();
  }

  const updated = await withAudit(
    (tx) =>
      tx.webhooks.update({
        where: { id: hookId },
        data: {
          name: values.name,
          events: values.events,
          enabled: values.enabled,
          ...(values.url && { url: encryptServerPassword(values.url) }),
        },
        select: webhookRowSelect,
      }),
    () => [
      actor.userId,
      targetId(hook.target),
      auditAction(hook.target, "update"),
      {
        id: hookId,
        name: values.name,
        events: values.events,
        enabled: values.enabled,
        ...(values.url && { host: new URL(values.url).host }),
      },
    ],
  );
  return toWebhookRow(updated);
}

// Replaces the signing secret of a generic webhook; the new one is returned once
export async function rotateWebhookSecretAs(
  actor: Actor,
  id: string,
  expected?: ResourceTarget,
): Promise<{ secret: string }> {
  const hookId = parse(resourceId, id);
  const hook = await findManagedHook(actor, hookId, expected);
  if (hook.type !== "generic") {
    throw new ServerError(
      "Only generic webhooks are signed",
      "ValidationError",
    );
  }
  requireServerCredentialsKey();
  const secret = newSecret();
  await withAudit(
    (tx) =>
      tx.webhooks.update({
        where: { id: hookId },
        data: { secret: encryptServerPassword(secret) },
      }),
    () => [
      actor.userId,
      targetId(hook.target),
      auditAction(hook.target, "rotate-secret"),
      { id: hookId, name: hook.name },
    ],
  );
  return { secret };
}

export async function deleteWebhookAs(
  actor: Actor,
  id: string,
  expected?: ResourceTarget,
): Promise<void> {
  const hookId = parse(resourceId, id);
  const hook = await findManagedHook(actor, hookId, expected);
  await withAudit(
    (tx) =>
      tx.webhooks.update({
        where: { id: hookId },
        data: { deletedAt: new Date(), enabled: false },
      }),
    () => [
      actor.userId,
      targetId(hook.target),
      auditAction(hook.target, "delete"),
      { id: hookId, name: hook.name },
    ],
  );
}

// Sends a test notification through the GBX service, which owns all outbound delivery
export async function testWebhookAs(
  actor: Actor,
  id: string,
  expected?: ResourceTarget,
): Promise<WebhookTestResult> {
  const hookId = parse(resourceId, id);
  const hook = await findManagedHook(actor, hookId, expected);
  return gbxService.testWebhook(
    hookId,
    hook.server ? { id: hook.server.id, name: hook.server.name } : undefined,
  );
}
