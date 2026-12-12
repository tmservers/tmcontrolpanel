import { type Actor, actorHasPermission, requirePermission } from "@/lib/actor";
import { getCloudProvider } from "@/lib/cloud/registry";
import { getClient } from "@/lib/dbclient";
import { gbxService, publishServerEvent } from "@/lib/gbx-service";
import { assertResourceId } from "@/lib/resource-id";
import { assertCloudServerId } from "@/services/cloud/servers";
import {
  toWatchdogSettings,
  watchdogHetznerPermissions,
  watchdogPermissions,
  watchdogSelect,
} from "@/services/database/watchdog";
import { ServerError } from "@/types/responses";
import {
  type WatchdogSettings,
  watchdogSettingsSchema,
} from "@tmcontrolpanel/shared";
import "server-only";
import { logAudit, withAudit } from "./audit-logs";

// A recovery action controls a cloud machine, so server admin rights alone don't grant it.
// Returns the old hetznerServerId column value, still written so a rollback keeps Hetzner targets.
async function requireCloudTarget(
  actor: Actor,
  serverId: string,
  target: WatchdogSettings,
): Promise<number | null> {
  if (target.action === "notify") return null;
  const projectId = target.hetznerProjectId;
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
  const machineId = target.cloudServerId ?? "";
  if (hetzner && !/^[1-9]\d{0,15}$/.test(machineId)) {
    throw new ServerError(
      "Enter the numeric ID of the Hetzner server",
      "ValidationError",
    );
  }
  assertCloudServerId(machineId);
  const hetznerServerId = hetzner ? Number(machineId) : null;

  const current = await db.serverWatchdogs.findUnique({
    where: { serverId },
    select: watchdogSelect,
  });
  // Targets stored with "notify" were never checked, and a new action needs approval too
  const approved =
    current?.action === target.action &&
    current.hetznerProjectId === target.hetznerProjectId &&
    current.cloudServerId === target.cloudServerId &&
    current.tmServerNumber === target.tmServerNumber;
  if (approved) return hetznerServerId;
  if (!actorHasPermission(actor, watchdogHetznerPermissions(projectId))) {
    throw new ServerError(
      "You need admin rights on the cloud project to set up this recovery action",
      "Unauthorized",
    );
  }
  // Hetzner ids are global, so this also stops linking another project's machine
  const provider = await getCloudProvider(projectId);
  if (!(await provider.getServer(machineId))) {
    throw new ServerError(
      "That machine is not in the cloud project",
      "NotFound",
    );
  }
  return hetznerServerId;
}

export async function saveServerWatchdogAs(
  actor: Actor,
  serverId: string,
  input: WatchdogSettings,
): Promise<WatchdogSettings> {
  requirePermission(actor, watchdogPermissions(serverId));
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
  const hetznerServerId = await requireCloudTarget(actor, serverId, values);

  const saved = await withAudit(
    (tx) =>
      tx.serverWatchdogs.upsert({
        where: { serverId },
        create: { serverId, ...values, hetznerServerId },
        update: { ...values, hetznerServerId },
        select: watchdogSelect,
      }),
    () => [actor.userId, serverId, "server.watchdog.update", values],
  );
  await publishServerEvent({ type: "server.watchdog.updated", serverId });
  return toWatchdogSettings(saved);
}

// Silences the ongoing incident on the worker that owns the server, so it works across the cluster
export async function acknowledgeWatchdogAs(
  actor: Actor,
  serverId: string,
): Promise<void> {
  requirePermission(actor, watchdogPermissions(serverId));
  const server = await getClient().servers.findFirst({
    where: { id: serverId, deletedAt: null },
    select: { id: true },
  });
  if (!server) throw new ServerError("Server not found", "NotFound");

  const { state } = await gbxService.acknowledgeWatchdog(serverId);
  if (state === "none") {
    throw new ServerError(
      "The watchdog has no ongoing incident for this server",
      "NoWatchdogIncident",
    );
  }
  if (state === "acknowledged") {
    await logAudit(actor.userId, serverId, "server.watchdog.acknowledge");
  }
}
