"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { getClient } from "@/lib/dbclient";
import { publishServerEvent } from "@/lib/gbx-service";
import { assertResourceId } from "@/lib/resource-id";
import { hasPermissionSync } from "@/lib/utils";
import {
  toWatchdogSettings,
  watchdogHetznerPermissions,
  watchdogPermissions,
  watchdogSelect,
} from "@/services/database/watchdog";
import { ServerError, ServerResponse } from "@/types/responses";
import {
  type WatchdogSettings,
  watchdogSettingsSchema,
} from "@tmcontrolpanel/shared";
import type { Session } from "next-auth";
import { withAudit } from "./server-only/audit-logs";

// A recovery action controls a Hetzner machine, so server admin rights alone don't grant it
async function requireHetznerTarget(
  session: Session,
  serverId: string,
  next: WatchdogSettings,
): Promise<void> {
  if (next.action === "notify") return;
  const projectId = next.hetznerProjectId;
  assertResourceId(projectId);
  const db = getClient();
  const project = await db.hetznerProjects.findFirst({
    where: { id: projectId, deletedAt: null },
    select: { id: true },
  });
  if (!project) {
    throw new ServerError("Hetzner project not found", "NotFound");
  }

  const current = await db.serverWatchdogs.findUnique({
    where: { serverId },
    select: watchdogSelect,
  });
  // Targets stored with "notify" were never checked, and a new action needs approval too
  const approved =
    current?.action === next.action &&
    current.hetznerProjectId === next.hetznerProjectId &&
    current.hetznerServerId === next.hetznerServerId &&
    current.tmServerNumber === next.tmServerNumber;
  if (
    !approved &&
    !hasPermissionSync(session, watchdogHetznerPermissions(projectId))
  ) {
    throw new ServerError(
      "You need admin rights on the Hetzner project to set up this recovery action",
      "Unauthorized",
    );
  }
}

export async function saveServerWatchdog(
  serverId: string,
  input: WatchdogSettings,
): Promise<ServerResponse<WatchdogSettings>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(
    watchdogPermissions(serverId),
    async (session) => {
      const parsed = watchdogSettingsSchema.safeParse(input);
      if (!parsed.success) {
        throw new ServerError(
          parsed.error.issues.map((i) => i.message).join("; "),
          "ValidationError",
        );
      }
      const values = parsed.data;
      const server = await getClient().servers.findFirst({
        where: { id: serverId, deletedAt: null },
        select: { id: true },
      });
      if (!server) throw new ServerError("Server not found", "NotFound");
      await requireHetznerTarget(session, serverId, values);

      const saved = await withAudit(
        (tx) =>
          tx.serverWatchdogs.upsert({
            where: { serverId },
            create: { serverId, ...values },
            update: values,
            select: watchdogSelect,
          }),
        () => [session.user.id, serverId, "server.watchdog.update", values],
      );
      await publishServerEvent({ type: "server.watchdog.updated", serverId });
      return toWatchdogSettings(saved);
    },
  );
}
