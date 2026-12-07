"use server";
import { doServerActionWithAuth } from "@/lib/actions";
import { getCloudProvider } from "@/lib/cloud/registry";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import { getErrorMessage } from "@/lib/utils";
import { assertCloudServerId } from "@/services/cloud/servers";
import { ServerError, type ServerResponse } from "@/types/responses";
import { logAudit } from "../database/server-only/audit-logs";
import { forgetRecentlyCreated } from "./server-only/panel-target";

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
      if (!(await provider.getServer(serverId))) {
        throw new ServerError("Server not found", "CloudServerNotFound");
      }
      try {
        if (action === "on") await provider.powerOn(serverId);
        else if (action === "off") await provider.powerOff(serverId);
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

export async function deleteCloudServer(
  projectId: string,
  serverId: string,
): Promise<ServerResponse> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(
    ["hetzner:servers:delete", `hetzner:${projectId}:admin`],
    async (session) => {
      const provider = await getCloudProvider(projectId);
      if (!(await provider.getServer(serverId))) {
        throw new ServerError("Server not found", "CloudServerNotFound");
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
      });
    },
  );
}
