"use server";
import { doServerActionWithAuth } from "@/lib/actions";
import { getCloudProvider } from "@/lib/cloud/registry";
import { STACK_DIR_SHELL, listStacks } from "@/lib/cloud/stacks";
import type { CloudServer } from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import { executeSSHScript } from "@/lib/ssh";
import { getErrorMessage } from "@/lib/utils";
import { assertCloudServerId } from "@/services/cloud/servers";
import { ServerError, type ServerResponse } from "@/types/responses";
import { logAudit } from "../database/server-only/audit-logs";
import { connectToCloudMachine } from "./server-only/machines";
import { forgetRecentlyCreated } from "./server-only/panel-target";
import { startMachine, stopMachineOnPurpose } from "./server-only/power";

export type CloudPowerAction = "on" | "off" | "reboot";
const POWER_ACTIONS: CloudPowerAction[] = ["on", "off", "reboot"];

export async function cloudServerPower(
  projectId: string,
  serverId: string,
  action: CloudPowerAction,
): Promise<ServerResponse> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(
    ["hetzner:servers:manage", `hetzner:${projectId}:admin`],
    async (session) => {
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
          session.user.id,
          projectId,
          "cloud.server.power",
          { id: serverId, action },
          getErrorMessage(error).slice(-100),
        );
        throw error;
      }
      await logAudit(session.user.id, projectId, "cloud.server.power", {
        id: serverId,
        action,
      });
    },
  );
}

// For an own VPS this unlinks the machine; stopStacks first runs each stack's down.sh
export async function deleteCloudServer(
  projectId: string,
  serverId: string,
  options: { stopStacks?: boolean } = {},
): Promise<ServerResponse> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(
    ["hetzner:servers:delete", `hetzner:${projectId}:admin`],
    async (session) => {
      const provider = await getCloudProvider(projectId);
      const server = await provider.getServer(serverId);
      if (!server) {
        throw new ServerError("Server not found", "CloudServerNotFound");
      }
      if (provider.kind === "custom" && options.stopStacks === true) {
        await stopAllStacks(projectId, server);
      }
      const db = getClient();
      const record = await db.cloudServers.findUnique({
        where: { projectId_externalId: { projectId, externalId: serverId } },
        select: { keyPairName: true, staticIpName: true },
      });

      await provider.deleteServer(serverId, {
        keyPairName: record?.keyPairName ?? null,
        staticIpName: record?.staticIpName ?? null,
      });
      // Hard delete: the SSH key is useless without the machine, and names can be reused
      await db.cloudServers.deleteMany({
        where: { projectId, externalId: serverId },
      });
      await forgetRecentlyCreated(projectId, serverId).catch(() => undefined);

      await logAudit(session.user.id, projectId, "cloud.server.delete", {
        id: serverId,
        provider: provider.kind,
        stopStacks:
          provider.kind === "custom" ? !!options.stopStacks : undefined,
      });
    },
  );
}

// Stops every stack but leaves files, images and Docker in place; the host is never wiped
async function stopAllStacks(projectId: string, server: CloudServer) {
  const stacks = listStacks(server.name, server.tags);
  if (!stacks.length) return;
  const conn = await connectToCloudMachine(projectId, server);
  try {
    const script = stacks
      .map((s) => {
        const down = `${STACK_DIR_SHELL}/stack-${s.number}/down.sh`;
        return `if [ -x "${down}" ]; then "${down}"; fi`;
      })
      .join("\n");
    await executeSSHScript(conn, `set -e\n${script}`);
  } finally {
    conn.end();
  }
}
