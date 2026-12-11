"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession } from "@/lib/actor";
import type { WebhookRow } from "@/services/database/webhooks";
import { ServerResponse } from "@/types/responses";
import type { WebhookTestResult } from "@tmcontrolpanel/shared";
import {
  type CreateWebhookInput,
  type UpdateWebhookInput,
  createWebhookAs,
  deleteWebhookAs,
  rotateWebhookSecretAs,
  testWebhookAs,
  updateWebhookAs,
} from "./server-only/webhooks";

// Creates a webhook; a generic one gets a signing secret, returned once
export async function createWebhook(
  input: CreateWebhookInput,
): Promise<ServerResponse<{ webhook: WebhookRow; secret: string | null }>> {
  return doServerActionWithAuth([], (session) =>
    createWebhookAs(actorFromSession(session), input),
  );
}

export async function updateWebhook(
  id: string,
  input: UpdateWebhookInput,
): Promise<ServerResponse<WebhookRow>> {
  return doServerActionWithAuth([], (session) =>
    updateWebhookAs(actorFromSession(session), id, input),
  );
}

// Replaces the signing secret of a generic webhook; the new one is returned once
export async function rotateWebhookSecret(
  id: string,
): Promise<ServerResponse<{ secret: string }>> {
  return doServerActionWithAuth([], (session) =>
    rotateWebhookSecretAs(actorFromSession(session), id),
  );
}

export async function deleteWebhook(id: string): Promise<ServerResponse> {
  return doServerActionWithAuth([], (session) =>
    deleteWebhookAs(actorFromSession(session), id),
  );
}

// Sends a test notification through the GBX service, which owns all outbound delivery
export async function testWebhook(
  id: string,
): Promise<ServerResponse<WebhookTestResult>> {
  return doServerActionWithAuth([], (session) =>
    testWebhookAs(actorFromSession(session), id),
  );
}
