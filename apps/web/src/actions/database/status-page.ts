"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession } from "@/lib/actor";
import { assertResourceId } from "@/lib/resource-id";
import {
  statusPagePermissions,
  type ServerStatusPage,
} from "@/services/public-status";
import { ServerResponse } from "@/types/responses";
import {
  regenerateServerStatusPageSlugAs,
  saveServerStatusPageAs,
} from "./server-only/status-page";

export async function saveServerStatusPage(
  serverId: string,
  input: unknown,
): Promise<ServerResponse<ServerStatusPage>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(statusPagePermissions(serverId), (session) =>
    saveServerStatusPageAs(actorFromSession(session), serverId, input),
  );
}

// A new slug retires the old public URL, embeds and badges
export async function regenerateServerStatusPageSlug(
  serverId: string,
): Promise<ServerResponse<ServerStatusPage>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(statusPagePermissions(serverId), (session) =>
    regenerateServerStatusPageSlugAs(actorFromSession(session), serverId),
  );
}
