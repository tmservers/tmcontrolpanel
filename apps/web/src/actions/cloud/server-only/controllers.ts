import type { CloudProvider, CloudServer } from "@/lib/cloud/types";
import { isControllerType } from "@/lib/controllers/definitions";
import { failureText } from "@/lib/controllers/inspect";
import type { StackTemplates } from "@/lib/controllers/plan";
import { getClient } from "@/lib/dbclient";
import { logger } from "@/lib/logger";
import { decryptServerPassword } from "@/lib/server-credentials";
import { connectToSSHServer, runSSHScript } from "@/lib/ssh";
import { ServerError } from "@/types/responses";
import { readFileSync } from "fs";
import path from "path";
import { packageDirectorySync } from "pkg-dir";
import "server-only";
import type { Client } from "ssh2";
import {
  connectToCloudMachine,
  getCloudMachine,
  getProvisioningProvider,
} from "./machines";

export const controllerPermissions = (serverId: string) => [
  `servers:${serverId}:admin`,
  `group:servers:${serverId}:admin`,
];

// Linking hands a machine's container to server admins, and installing changes its stack, so both
// need rights on the cloud project as well
export const controllerProjectPermissions = (projectId: string) => [
  "hetzner:servers:manage",
  `hetzner:${projectId}:admin`,
];

export async function withMachine<T>(
  projectId: string,
  machineId: string,
  run: (
    conn: Client,
    machine: { provider: CloudProvider; server: CloudServer },
  ) => Promise<T>,
): Promise<T> {
  const provider = await getProvisioningProvider(projectId);
  const server = await getCloudMachine(provider, machineId);
  const conn = await connectToCloudMachine(projectId, server);
  try {
    return await run(conn, { provider, server });
  } finally {
    conn.end();
  }
}

// The machine of a server outside a cloud project, reached with the key made for that server
export async function withServerMachine<T>(
  serverId: string,
  run: (conn: Client) => Promise<T>,
): Promise<T> {
  const db = getClient();
  const machine = await db.serverMachines.findFirst({
    where: { serverId, server: { deletedAt: null } },
  });
  if (!machine) {
    throw new ServerError(
      "No machine is connected to this server",
      "ServerMachineNotFound",
    );
  }
  const { publicKey, hostKeyFingerprint } = machine;
  const conn = await connectToSSHServer(
    machine.host,
    machine.sshPort,
    machine.username,
    decryptServerPassword(machine.privateKey),
    {
      hostKeyFingerprint,
      // The key identifies the machine, which may have been replaced in the meantime
      save: async (fingerprint) => {
        await db.serverMachines.updateMany({
          where: { serverId, publicKey, hostKeyFingerprint: null },
          data: { hostKeyFingerprint: fingerprint },
        });
      },
    },
  );
  try {
    return await run(conn);
  } finally {
    conn.end();
  }
}

export function withLinkedMachine<T>(
  serverId: string,
  link: Pick<ControllerLinkRow, "projectId" | "cloudServerId">,
  run: (conn: Client) => Promise<T>,
): Promise<T> {
  return link.projectId && link.cloudServerId
    ? withMachine(link.projectId, link.cloudServerId, run)
    : withServerMachine(serverId, run);
}

// Errors reach the browser, the audit log and Sentry, so known secrets are cut out first
export async function runControllerScript(
  conn: Client,
  script: string,
  secrets: string[] = [],
): Promise<string> {
  const { output, code } = await runSSHScript(conn, script);
  if (code !== 0) {
    throw new ServerError(
      failureText(output, secrets).slice(-600) ||
        `The command on the machine failed with code ${code}`,
      "ControllerCommandFailed",
    );
  }
  return output;
}

export interface ControllerLinkRow {
  type: string;
  // Both null when the controller runs on the server's own machine
  projectId: string | null;
  cloudServerId: string | null;
  container: string;
}

export async function findControllerLink(
  serverId: string,
): Promise<ControllerLinkRow | null> {
  return getClient().serverControllers.findFirst({
    where: { serverId, server: { deletedAt: null } },
    select: {
      type: true,
      projectId: true,
      cloudServerId: true,
      container: true,
    },
  });
}

export async function requireControllerLink(serverId: string) {
  const link = await findControllerLink(serverId);
  if (!link || !isControllerType(link.type)) {
    throw new ServerError(
      "No server controller is linked to this server",
      "NotFound",
    );
  }
  return { ...link, type: link.type };
}

export const stackContainer = (serverNumber: number, type: string) =>
  `stack-${serverNumber}-${type}-1`;

// Remembers the controller the panel just set up with a server, or forgets the one of the old
// machine. Never throws: the server exists either way and can be linked by hand.
export async function linkProvisionedController(
  serverId: string,
  stack: { projectId: string; machineId: string; serverNumber: number },
  type: string | undefined,
): Promise<void> {
  try {
    const db = getClient();
    if (!isControllerType(type)) {
      await db.serverControllers.deleteMany({ where: { serverId } });
      return;
    }
    const data = {
      type,
      projectId: stack.projectId,
      cloudServerId: stack.machineId,
      container: stackContainer(stack.serverNumber, type),
    };
    await db.serverControllers.upsert({
      where: { serverId },
      create: { serverId, ...data },
      update: data,
    });
  } catch (error) {
    logger.warn(
      { meta: { module: "controllers", serverId }, error },
      "Could not link the server controller",
    );
  }
}

// Drops links to containers that are gone with their machine or Trackmania server
export async function forgetControllers(
  projectId: string,
  machineId: string,
  serverNumber?: number,
): Promise<void> {
  await getClient().serverControllers.deleteMany({
    where: {
      projectId,
      cloudServerId: machineId,
      ...(serverNumber !== undefined && {
        container: { startsWith: `stack-${serverNumber}-` },
      }),
    },
  });
}

const shipped = (file: string) =>
  readFileSync(
    path.join(packageDirectorySync() || process.cwd(), "hetzner", file),
    "utf-8",
  );

export const stackTemplates = (): StackTemplates => ({
  controllers: {
    evosc: shipped("evosc/docker-compose.yml"),
    maniacontrol: shipped("maniacontrol/docker-compose.yml"),
    minicontrol: shipped("minicontrol/docker-compose.yml"),
    pyplanet: shipped("pyplanet/docker-compose.yml"),
  },
  mysql: shipped("docker-configs/docker-compose.mysql.yml"),
});

export const pyplanetSettings = () => shipped("pyplanet/base.py");
