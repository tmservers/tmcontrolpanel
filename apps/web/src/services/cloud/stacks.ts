import {
  connectToCloudMachine,
  getCloudMachine,
  getProvisioningProvider,
} from "@/actions/cloud/server-only/machines";
import { logAudit } from "@/actions/database/server-only/audit-logs";
import { doServerActionWithAuth } from "@/lib/actions";
import {
  CLOUD_INIT_STATE_SCRIPT,
  PROVISION_STATE_SCRIPT,
  parseCloudInitState,
  parseProvisionState,
} from "@/lib/cloud/ssh-provisioning";
import {
  MAX_STACK_NUMBER,
  listStacks,
  type CloudStack,
} from "@/lib/cloud/stacks";
import type { CloudServer, CloudServerStatus } from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { gbxService } from "@/lib/gbx-service";
import { assertResourceId } from "@/lib/resource-id";
import { executeSSHScript, runSSHScript } from "@/lib/ssh";
import { getErrorMessage } from "@/lib/utils";
import { ServerError, type ServerResponse } from "@/types/responses";
import "server-only";
import {
  assertCloudServerId,
  canReadCredentials,
  viewPermissions,
} from "./servers";

export type CloudLogTarget = "dedicated" | "filemanager" | "servercontroller";
const LOG_TARGETS: CloudLogTarget[] = [
  "dedicated",
  "filemanager",
  "servercontroller",
];
// The controller type comes from a tag and ends up in a shell command
const CONTROLLERS = ["evosc", "maniacontrol", "minicontrol", "pyplanet"];

export type CloudProvisioningStage =
  | "creating"
  | "booting"
  | "installing"
  | "connected"
  | "failed";

export interface CloudProvisioningStatus {
  stage: CloudProvisioningStage;
  status: CloudServerStatus;
  ip: string | null;
  serverType: string;
  createdAt: string;
  // Null when no panel server is linked to this machine
  panelConnected: boolean | null;
  // Tail of the setup log, for machines set up over SSH (own VPS)
  log: string | null;
}

export function cloudProvisioningStage(
  status: CloudServerStatus,
  panelConnected: boolean | null,
): CloudProvisioningStage {
  switch (status) {
    case "creating":
      return "creating";
    case "starting":
    case "off":
    case "stopping":
    case "rebuilding":
      return "booting";
    case "running":
      return panelConnected ? "connected" : "installing";
    default:
      return "failed";
  }
}

// Own VPS: the setup script runs in the background on the host and reports through files
async function sshProvisioningStage(
  projectId: string,
  server: CloudServer,
  panelConnected: boolean | null,
): Promise<{ stage: CloudProvisioningStage; log: string | null }> {
  if (server.status !== "running") return { stage: "booting", log: null };
  let progress;
  try {
    const conn = await connectToCloudMachine(projectId, server);
    try {
      progress = parseProvisionState(
        (await runSSHScript(conn, PROVISION_STATE_SCRIPT)).output,
      );
    } finally {
      conn.end();
    }
  } catch (error) {
    return { stage: "booting", log: getErrorMessage(error) };
  }
  const stage: CloudProvisioningStage =
    progress.state === "failed"
      ? "failed"
      : progress.state === "succeeded" && panelConnected !== false
        ? "connected"
        : progress.state === "none"
          ? "creating"
          : "installing";
  return { stage, log: progress.log };
}

// Lightsail: a running machine whose user-data script failed would otherwise show "installing" forever
async function cloudInitStage(
  projectId: string,
  server: CloudServer,
): Promise<{ stage: CloudProvisioningStage; log: string | null }> {
  try {
    const conn = await connectToCloudMachine(projectId, server);
    try {
      const progress = parseCloudInitState(
        (await runSSHScript(conn, CLOUD_INIT_STATE_SCRIPT)).output,
      );
      return {
        stage: progress.failed ? "failed" : "installing",
        log: progress.log || null,
      };
    } finally {
      conn.end();
    }
  } catch {
    // SSH comes up partway through boot; until then there is nothing to report
    return { stage: "installing", log: null };
  }
}

export async function getCloudStacks(
  projectId: string,
  serverId: string,
): Promise<ServerResponse<CloudStack[]>> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(viewPermissions(projectId), async () => {
    const provider = await getProvisioningProvider(projectId);
    const server = await getCloudMachine(provider, serverId);
    return listStacks(server.name, server.tags);
  });
}

export async function getCloudProvisioning(
  projectId: string,
  serverId: string,
  panelServerId?: string,
): Promise<ServerResponse<CloudProvisioningStatus>> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  if (panelServerId) assertResourceId(panelServerId);
  return doServerActionWithAuth(viewPermissions(projectId), async (session) => {
    const provider = await getProvisioningProvider(projectId);
    const server = await getCloudMachine(provider, serverId);

    // Only report on a panel server that actually points at this machine
    let panelConnected: boolean | null = null;
    if (panelServerId && server.ipv4) {
      const panelServer = await getClient().servers.findFirst({
        where: { id: panelServerId, host: server.ipv4, deletedAt: null },
        select: { id: true },
      });
      if (panelServer) {
        panelConnected = await gbxService
          .serverStatus(panelServer.id)
          .then((status) => status.isConnected)
          .catch(() => false);
      }
    }

    let stage = cloudProvisioningStage(server.status, panelConnected);
    let log: string | null = null;
    if (provider.capabilities.provisioning === "ssh") {
      ({ stage, log } = await sshProvisioningStage(
        projectId,
        server,
        panelConnected,
      ));
    } else if (stage === "installing") {
      ({ stage, log } = await cloudInitStage(projectId, server));
    }
    // The setup log traces commands that carry stack passwords
    if (!canReadCredentials(session, projectId)) log = null;

    return {
      stage,
      status: server.status,
      ip: server.ipv4,
      serverType: server.serverType,
      createdAt: server.createdAt,
      panelConnected,
      log,
    };
  });
}

export async function getCloudStackLogs(
  projectId: string,
  serverId: string,
  serverNumber: number,
  target: CloudLogTarget = "dedicated",
): Promise<ServerResponse<string>> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(
    ["hetzner:servers:manage", `hetzner:${projectId}:admin`],
    async (session) => {
      const audit = (error?: string) =>
        logAudit(
          session.user.id,
          projectId,
          "cloud.server.stack.logs",
          { id: serverId, serverNumber, target },
          error,
        );
      if (
        !Number.isInteger(serverNumber) ||
        serverNumber < 0 ||
        serverNumber > MAX_STACK_NUMBER
      ) {
        throw new ServerError(
          "Invalid Trackmania server number",
          "InvalidTMServerNumber",
        );
      }
      if (!LOG_TARGETS.includes(target)) {
        throw new ServerError("Invalid log target", "InvalidLogTarget");
      }

      const provider = await getProvisioningProvider(projectId);
      const server = await getCloudMachine(provider, serverId);
      const stack = listStacks(server.name, server.tags).find(
        (s) => s.number === serverNumber,
      );
      if (!stack) {
        throw new ServerError(
          "Trackmania server not found on this machine",
          "CloudStackNotFound",
        );
      }
      let container: string = target;
      if (target === "servercontroller") {
        if (!stack.controller || !CONTROLLERS.includes(stack.controller)) {
          throw new ServerError(
            "Server controller not configured for this server",
            "ServerControllerNotConfigured",
          );
        }
        container = stack.controller;
      }

      const conn = await connectToCloudMachine(projectId, server);
      try {
        const result = await executeSSHScript(
          conn,
          `docker logs --tail 500 stack-${serverNumber}-${container}-1`,
        );
        await audit();
        return result.stdout;
      } catch (error) {
        await audit(getErrorMessage(error).slice(-100));
        throw error;
      } finally {
        conn.end();
      }
    },
  );
}
