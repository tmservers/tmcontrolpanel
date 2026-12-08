"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { getCloudProvider } from "@/lib/cloud/registry";
import { getClient } from "@/lib/dbclient";
import { publishServerEvent } from "@/lib/gbx-service";
import { assertResourceId } from "@/lib/resource-id";
import { hasPermissionSync } from "@/lib/utils";
import { assertCloudServerId } from "@/services/cloud/servers";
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

// A recovery action controls a cloud machine, so server admin rights alone don't grant it.
// Returns the settings with only the target field of the project's provider kept.
async function requireCloudTarget(
  session: Session,
  serverId: string,
  next: WatchdogSettings,
): Promise<WatchdogSettings> {
  if (next.action === "notify") return next;
  const projectId = next.hetznerProjectId;
  assertResourceId(projectId);
  const db = getClient();
  const project = await db.cloudProjects.findFirst({
    where: { id: projectId, deletedAt: null },
    select: { id: true, provider: true },
  });
  if (!project) {
    throw new ServerError("Cloud project not found", "NotFound");
  }

  const hetzner = (project.provider ?? "hetzner") === "hetzner";
  const target: WatchdogSettings = hetzner
    ? { ...next, cloudServerId: null }
    : { ...next, hetznerServerId: null };
  if (hetzner ? !target.hetznerServerId : !target.cloudServerId) {
    throw new ServerError(
      "Enter the machine this server runs on",
      "ValidationError",
    );
  }

  const current = await db.serverWatchdogs.findUnique({
    where: { serverId },
    select: watchdogSelect,
  });
  // Targets stored with "notify" were never checked, and a new action needs approval too
  const approved =
    current?.action === target.action &&
    current.hetznerProjectId === target.hetznerProjectId &&
    current.hetznerServerId === target.hetznerServerId &&
    current.cloudServerId === target.cloudServerId &&
    current.tmServerNumber === target.tmServerNumber;
  if (approved) return target;
  if (!hasPermissionSync(session, watchdogHetznerPermissions(projectId))) {
    throw new ServerError(
      "You need admin rights on the cloud project to set up this recovery action",
      "Unauthorized",
    );
  }
  if (!hetzner) {
    const provider = await getCloudProvider(projectId);
    assertCloudServerId(target.cloudServerId!);
    if (!(await provider.getServer(target.cloudServerId!))) {
      throw new ServerError(
        "That machine is not in the cloud project",
        "NotFound",
      );
    }
  }
  return target;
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
      let values = parsed.data;
      const server = await getClient().servers.findFirst({
        where: { id: serverId, deletedAt: null },
        select: { id: true },
      });
      if (!server) throw new ServerError("Server not found", "NotFound");
      values = await requireCloudTarget(session, serverId, values);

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
