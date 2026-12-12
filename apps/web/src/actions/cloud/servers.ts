"use server";
import { doServerActionWithAuth } from "@/lib/actions";
import { getCloudProvider } from "@/lib/cloud/registry";
import { STACK_DIR_SHELL, listStacks } from "@/lib/cloud/stacks";
import type { CloudServer } from "@/lib/cloud/types";
import { assertResourceId } from "@/lib/resource-id";
import { executeSSHScript } from "@/lib/ssh";
import { assertCloudServerId } from "@/services/cloud/servers";
import { ServerError, type ServerResponse } from "@/types/responses";
import { logAudit } from "../database/server-only/audit-logs";
import { connectToCloudMachine } from "./server-only/machines";
import { applyCloudPower, type CloudPowerAction } from "./server-only/power";
import { destroyMachine } from "./server-only/provision";

export type { CloudPowerAction };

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
      await applyCloudPower(session.user.id, projectId, serverId, action);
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
      await destroyMachine(projectId, provider, serverId);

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
