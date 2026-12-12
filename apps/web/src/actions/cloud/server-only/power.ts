import { logAudit } from "@/actions/database/server-only/audit-logs";
import {
  decidePower,
  powerWindowSchema,
  type PlayerActivity,
  type PowerWindow,
} from "@/lib/cloud/power-schedule";
import { getCloudProvider } from "@/lib/cloud/registry";
import type { CloudProvider, CloudServer } from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { gbxService } from "@/lib/gbx-service";
import { logger } from "@/lib/logger";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import "server-only";

// Panel servers that point at the machine's public IP
async function linkedPanelServers(server: CloudServer): Promise<string[]> {
  if (!server.ipv4) return [];
  const rows = await getClient().servers.findMany({
    where: { host: server.ipv4, deletedAt: null },
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

export const machineActivity = async (server: CloudServer) =>
  serversActivity(await linkedPanelServers(server));

// "unknown" (GBX unreachable) counts as busy, so a machine is never stopped on a guess
export async function serversActivity(ids: string[]): Promise<PlayerActivity> {
  let unknown = false;
  for (const id of ids) {
    try {
      const status = await gbxService.serverStatus(id);
      // Nobody can play on a server the panel can't reach
      if (!status.isConnected) continue;
      const live = await gbxService.liveSnapshot(id);
      if (live.activePlayers.length > 0) return "busy";
    } catch {
      unknown = true;
    }
  }
  return unknown ? "unknown" : "idle";
}

// Stops the machine and marks it, after taking its panel servers offline so the watchdog stands down
export async function stopMachineOnPurpose(
  projectId: string,
  provider: CloudProvider,
  server: CloudServer,
): Promise<void> {
  for (const id of await linkedPanelServers(server)) {
    await gbxService.disconnect(id).catch(() => undefined);
  }
  await markStoppedOnPurpose(projectId, server.id, new Date());
  await provider.powerOff(server.id);
}

// Tells the webhooks of every panel server on the machine; cloud projects have no webhook
// target of their own. Best effort: a failed notification never fails the power action.
async function emitMachineStateChanged(
  server: CloudServer,
  action: CloudPowerAction,
  source: "panel" | "schedule",
): Promise<void> {
  try {
    const data = {
      machineId: server.id,
      machineName: server.name,
      action,
      previousStatus: server.status,
      status: action === "off" ? "stopping" : "starting",
      source,
    };
    await Promise.all(
      (await linkedPanelServers(server)).map((id) =>
        gbxService
          .emitEvent(id, { type: "cloud.machine.state_changed", data })
          .catch((error) =>
            logger.warn(
              { error, serverId: id },
              "Could not publish the cloud machine event",
            ),
          ),
      ),
    );
  } catch (error) {
    logger.warn({ error }, "Could not publish the cloud machine event");
  }
}

export async function startMachine(
  projectId: string,
  provider: CloudProvider,
  server: CloudServer,
): Promise<void> {
  await provider.powerOn(server.id);
  await markStoppedOnPurpose(projectId, server.id, null);
  // The connection supervisor keeps retrying while the machine boots
  for (const id of await linkedPanelServers(server)) {
    void gbxService.reconnect(id).catch(() => undefined);
  }
}

async function markStoppedOnPurpose(
  projectId: string,
  externalId: string,
  at: Date | null,
): Promise<void> {
  await getClient().cloudServers.updateMany({
    where: { projectId, externalId, deletedAt: null },
    data: { stoppedOnPurposeAt: at },
  });
}

export type CloudPowerAction = "on" | "off" | "reboot";
export const POWER_ACTIONS: CloudPowerAction[] = ["on", "off", "reboot"];

// Callers check permissions first; this runs the action and audits it, failures included
export async function applyCloudPower(
  userId: string | null,
  projectId: string,
  serverId: string,
  action: CloudPowerAction,
): Promise<void> {
  if (!POWER_ACTIONS.includes(action)) {
    throw new ServerError("Invalid power action", "InvalidPowerAction");
  }
  const provider = await getCloudProvider(projectId);
  // The credentials scope the lookup, so a found server belongs to this project
  const server = await provider.getServer(serverId);
  if (!server) {
    throw new ServerError("Server not found", "CloudServerNotFound");
  }
  try {
    if (action === "on") await startMachine(projectId, provider, server);
    else if (action === "off")
      await stopMachineOnPurpose(projectId, provider, server);
    else await provider.reboot(serverId);
  } catch (error) {
    await logAudit(
      userId,
      projectId,
      "cloud.server.power",
      { id: serverId, action },
      getErrorMessage(error).slice(-100),
    );
    throw error;
  }
  await logAudit(userId, projectId, "cloud.server.power", {
    id: serverId,
    action,
  });
  await emitMachineStateChanged(server, action, "panel");
}

function parseWindows(value: unknown): PowerWindow[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((w) => {
    const parsed = powerWindowSchema.safeParse(w);
    return parsed.success ? [parsed.data] : [];
  });
}

// One scheduler pass over every enabled schedule; returns how many machines were started or stopped
export async function runPowerTick(now = new Date()): Promise<number> {
  const db = getClient();
  const schedules = await db.cloudPowerSchedules.findMany({
    where: { enabled: true, cloudServer: { deletedAt: null } },
    include: {
      cloudServer: { select: { projectId: true, externalId: true } },
    },
  });

  const providers = new Map<string, Promise<CloudProvider>>();
  let actions = 0;
  for (const schedule of schedules) {
    const { projectId, externalId } = schedule.cloudServer;
    const log = { meta: { module: "cloud-power", projectId, externalId } };
    try {
      if (!providers.has(projectId)) {
        providers.set(projectId, getCloudProvider(projectId));
      }
      const provider = await providers.get(projectId)!;
      if (!provider.capabilities.schedules) continue;
      const server = await provider.getServer(externalId);
      if (!server) continue;

      const decision = decidePower({
        enabled: schedule.enabled,
        timezone: schedule.timezone,
        windows: parseWindows(schedule.windows),
        idleStopMinutes: schedule.idleStopMinutes,
        scheduleState: schedule.scheduleState,
        lastActiveAt: schedule.lastActiveAt,
        status: server.status,
        activity:
          server.status === "running" && schedule.idleStopMinutes > 0
            ? await machineActivity(server)
            : "unknown",
        now,
      });

      if (decision.action) {
        const details = {
          id: externalId,
          action: decision.action,
          reason: decision.reason,
        };
        try {
          if (decision.action === "stop") {
            await stopMachineOnPurpose(projectId, provider, server);
          } else {
            await startMachine(projectId, provider, server);
          }
          actions += 1;
          await logAudit(null, projectId, "cloud.server.schedule", details);
          await emitMachineStateChanged(
            server,
            decision.action === "stop" ? "off" : "on",
            "schedule",
          );
        } catch (error) {
          await logAudit(
            null,
            projectId,
            "cloud.server.schedule",
            details,
            getErrorMessage(error).slice(-100),
          );
          throw error;
        }
      }

      await db.cloudPowerSchedules.update({
        where: { cloudServerId: schedule.cloudServerId },
        data: {
          scheduleState: decision.scheduleState,
          lastActiveAt: decision.lastActiveAt,
        },
      });
    } catch (error) {
      // One broken project or machine must not stop the others
      logger.warn({ ...log, error }, "Cloud power schedule failed");
    }
  }
  return actions;
}
