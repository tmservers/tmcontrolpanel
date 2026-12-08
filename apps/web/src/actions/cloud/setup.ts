"use server";
import {
  CloudServerSetupSchema,
  type CloudServerSetupSchemaType,
} from "@/forms/admin/cloud/setup-steps/cloud/cloud-server-setup-schema";
import {
  TMServerSchema,
  type TMServerSchemaType,
} from "@/forms/admin/cloud/setup-steps/tm-server/tm-server-schema";
import { doServerActionWithAuth } from "@/lib/actions";
import { parseInput } from "@/lib/admin-inputs";
import { FREE_SLOTS_SCRIPT, parseFreeSlots } from "@/lib/cloud/preflight";
import {
  MAX_STACK_NUMBER,
  MIN_SERVER_MEMORY_GB,
  STACK_DIR_SHELL,
  dediCredentials,
  generateStackCredentials,
  listStacks,
  localControllerDatabase,
  nextStackNumber,
  stackPorts,
  stackTags,
  withoutStackTags,
} from "@/lib/cloud/stacks";
import {
  TRACKMANIA_PORTS,
  type CloudProvider,
  type CloudServer,
} from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { assertProvisioningChoices } from "@/lib/handlebars";
import { controllerForProvisioning } from "@/lib/hetzner-controller";
import { logger } from "@/lib/logger";
import { dediTemplate, tmServerTemplate } from "@/lib/provisioning-templates";
import { assertResourceId } from "@/lib/resource-id";
import { requireServerCredentialsKey } from "@/lib/server-credentials";
import { executeSSHScript, generateSSHKeyPair } from "@/lib/ssh";
import { getErrorMessage } from "@/lib/utils";
import { assertCloudServerId } from "@/services/cloud/servers";
import { ServerError, type ServerResponse } from "@/types/responses";
import { logAudit } from "../database/server-only/audit-logs";
import {
  connectToCloudMachine,
  encryptPrivateKey,
  getCloudMachine,
  getProvisioningProvider,
} from "./server-only/machines";
import {
  authorizePanelTarget,
  savePanelServer,
} from "./server-only/panel-target";

// AWS allows 50 tags per resource and every stack needs up to six; EC2 keeps Name and tmcp:managed
const AWS_MAX_TAGS: Partial<Record<CloudProvider["kind"], number>> = {
  lightsail: 50,
  ec2: 48,
};

export type CloudServerSetupResult = {
  server: CloudServer;
  panelServerId?: string;
  panelServerError?: string;
};

export type CloudStackResult = {
  serverNumber: number;
  name: string;
  panelServerId?: string;
  panelServerError?: string;
};

type StackAction = "restart" | "stop";

function redacted(input: {
  dediPassword?: string;
  roomPassword?: string;
  serverController?: { type: string; secret?: string };
}) {
  return {
    ...input,
    dediPassword: "*****",
    roomPassword: input.roomPassword ? "*****" : undefined,
    serverController: input.serverController && {
      ...input.serverController,
      secret: input.serverController.secret ? "*****" : undefined,
    },
  };
}

function assertStackNumber(n: number): void {
  if (!Number.isInteger(n) || n < 0 || n > MAX_STACK_NUMBER) {
    throw new ServerError(
      "Invalid Trackmania server number",
      "InvalidTMServerNumber",
    );
  }
}

async function runOnMachine(
  projectId: string,
  server: CloudServer,
  script: string,
): Promise<string> {
  const conn = await connectToCloudMachine(projectId, server);
  try {
    const result = await executeSSHScript(conn, script);
    if (result.stderr) {
      throw new ServerError(
        `Error executing command on server: ${result.stderr}`,
        "SSHCommandExecutionError",
      );
    }
    return result.stdout;
  } finally {
    conn.end();
  }
}

export async function createCloudServerSetup(
  projectId: string,
  data: CloudServerSetupSchemaType,
): Promise<ServerResponse<CloudServerSetupResult>> {
  assertResourceId(projectId);
  return doServerActionWithAuth(
    ["hetzner:servers:create", `hetzner:${projectId}:admin`],
    async (session) => {
      requireServerCredentialsKey();
      const input = parseInput(CloudServerSetupSchema, data);
      await authorizePanelTarget(session, input);
      const controller = controllerForProvisioning(input.serverController);
      assertProvisioningChoices("mysql", controller?.type);

      const audit = (error?: string, id?: string) =>
        logAudit(
          session.user.id,
          projectId,
          "cloud.server.create",
          { ...redacted(input), id },
          error,
        );

      const provider = await getProvisioningProvider(projectId);
      // The list already hides machines too small for a stack; don't trust the form on it
      const serverTypes = await provider.listServerTypes();
      if (!serverTypes.some((type) => type.id === input.serverType)) {
        throw new ServerError(
          `This server type is unavailable or has less than ${MIN_SERVER_MEMORY_GB} GB RAM`,
          "CloudServerTypeUnavailable",
        );
      }
      const keys = generateSSHKeyPair();
      const credentials = generateStackCredentials();
      const ports = stackPorts(0);
      const dediData = {
        ...dediCredentials(input),
        ...credentials,
        ...ports,
        stack_name: "stack-0",
        server_controller: controller,
        db: controller ? localControllerDatabase() : undefined,
      };

      // Saved before the slow create so a crash mid-way never leaves a machine without its key;
      // providers on this path use the requested name as the server id
      const db = getClient();
      const existing = await db.cloudServers.findUnique({
        where: { projectId_externalId: { projectId, externalId: input.name } },
        select: { id: true },
      });
      if (existing) {
        throw new ServerError(
          "A server with this name already exists in this project",
          "CloudServerNameTaken",
        );
      }
      const record = await db.cloudServers.create({
        data: {
          projectId,
          provider: provider.kind,
          externalId: input.name,
          publicKey: keys.publicKey,
          privateKey: encryptPrivateKey(keys.privateKey),
        },
      });

      let created;
      try {
        created = await provider.createServer({
          name: input.name,
          serverType: input.serverType,
          location: input.location,
          userData: (publicIp) =>
            dediTemplate({ ...dediData, public_ip: publicIp ?? undefined }),
          sshPublicKey: keys.publicKey,
          extraSshKeyIds:
            provider.kind === "hetzner" ? input.sshKeyIds : undefined,
          tags: {
            type: "dedi",
            ...stackTags(0, credentials, controller?.type),
          },
          ports: TRACKMANIA_PORTS,
        });
      } catch (error) {
        await db.cloudServers.deleteMany({ where: { id: record.id } });
        await audit(getErrorMessage(error).slice(-100));
        throw error;
      }
      const { server } = created;

      try {
        await db.cloudServers.update({
          where: { id: record.id },
          data: {
            externalId: server.id,
            keyPairName: created.keyPairName,
            staticIpName: created.staticIpName,
          },
        });
      } catch (error) {
        // Without its key the machine is unmanageable; don't leave it running on the bill
        await provider
          .deleteServer(server.id, {
            keyPairName: created.keyPairName,
            staticIpName: created.staticIpName,
          })
          .catch(() => undefined);
        await db.cloudServers.deleteMany({ where: { id: record.id } });
        await audit(getErrorMessage(error).slice(-100), server.id);
        throw error;
      }
      await audit(undefined, server.id);
      if (provider.kind === "hetzner") {
        await keepHetznerRollbackKey(
          server.id,
          keys.publicKey,
          record.privateKey,
        );
      }

      const panel = await savePanelServer(session, input, {
        id: server.id,
        projectId,
        name: server.name,
        ip: server.ipv4 ?? undefined,
        port: ports.xmlrpc_port,
        fm_port: ports.fm_port,
        password: credentials.superadmin_password,
        filemanagerPassword: credentials.filemanager_password,
      });
      return { server, ...panel };
    },
  );
}

// An older panel reads Hetzner keys from hetzner_servers; losing this row only affects rollbacks
async function keepHetznerRollbackKey(
  serverId: string,
  publicKey: string,
  privateKey: Uint8Array | null,
): Promise<void> {
  try {
    await getClient().hetznerServers.create({
      data: {
        hetznerId: Number(serverId),
        publicKey,
        privateKey: privateKey && new Uint8Array(privateKey),
      },
    });
  } catch (error) {
    logger.warn(
      { meta: { module: "cloud", serverId }, error },
      "Could not keep the Hetzner key for rollbacks",
    );
  }
}

export async function addCloudStack(
  projectId: string,
  serverId: string,
  data: TMServerSchemaType,
): Promise<ServerResponse<CloudStackResult>> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(
    ["hetzner:servers:create", `hetzner:${projectId}:admin`],
    async (session) => {
      requireServerCredentialsKey();
      const input = parseInput(TMServerSchema, data);
      await authorizePanelTarget(session, input);
      const controller = controllerForProvisioning(input.serverController);
      assertProvisioningChoices(undefined, controller?.type);

      const audit = (error?: string, serverNumber?: number) =>
        logAudit(
          session.user.id,
          projectId,
          "cloud.server.stack.add",
          { ...redacted(input), id: serverId, serverNumber },
          error,
        );

      const provider = await getProvisioningProvider(projectId);
      const server = await getCloudMachine(provider, serverId);
      // An own VPS gets its files from the first setup; extra stacks build on them
      if (
        provider.capabilities.provisioning === "ssh" &&
        !listStacks(server.name, server.tags).length
      ) {
        throw new ServerError(
          "Set up this machine before adding Trackmania servers",
          "CloudNotProvisioned",
        );
      }
      const n =
        provider.capabilities.provisioning === "ssh"
          ? await freeStackSlot(projectId, server)
          : nextStackNumber(server.tags);
      const credentials = generateStackCredentials();
      const newTags = stackTags(n, credentials, controller?.type);
      assertRoomForStack(provider, server, n, newTags);

      const ports = stackPorts(n);
      const script = tmServerTemplate({
        ...dediCredentials(input),
        ...credentials,
        ...ports,
        stack_name: `stack-${n}`,
        server_controller: controller,
        db: controller ? localControllerDatabase() : undefined,
      });

      try {
        await runOnMachine(projectId, server, script);
        await provider.setTags(server.id, { ...server.tags, ...newTags });
      } catch (error) {
        await audit(getErrorMessage(error).slice(-100), n);
        throw error;
      }
      await audit(undefined, n);

      const name = `${server.name} ${n + 1}`;
      const panel = await savePanelServer(session, input, {
        id: server.id,
        projectId,
        name,
        ip: server.ipv4 ?? undefined,
        port: ports.xmlrpc_port,
        fm_port: ports.fm_port,
        password: credentials.superadmin_password,
        filemanagerPassword: credentials.filemanager_password,
      });
      return { serverNumber: n, name, ...panel };
    },
  );
}

// Own VPS: the lowest slot that has no stack and whose ports nothing else holds
async function freeStackSlot(
  projectId: string,
  server: CloudServer,
): Promise<number> {
  const taken = new Set(
    listStacks(server.name, server.tags).map((s) => s.number),
  );
  const free = parseFreeSlots(
    await runOnMachine(projectId, server, FREE_SLOTS_SCRIPT),
  ).filter((n) => !taken.has(n));
  if (!free.length) {
    throw new ServerError(
      "No free Trackmania ports left on this machine",
      "CloudStackLimit",
    );
  }
  return free[0];
}

function assertRoomForStack(
  provider: CloudProvider,
  server: CloudServer,
  n: number,
  newTags: Record<string, string>,
): void {
  if (n > MAX_STACK_NUMBER) {
    throw new ServerError(
      `A machine runs at most ${MAX_STACK_NUMBER + 1} Trackmania servers`,
      "CloudStackLimit",
    );
  }
  const maxTags = AWS_MAX_TAGS[provider.kind];
  if (
    maxTags !== undefined &&
    Object.keys(server.tags).length + Object.keys(newTags).length > maxTags
  ) {
    throw new ServerError(
      "This AWS machine has no room for another Trackmania server (tag limit)",
      "CloudStackLimit",
    );
  }
}

async function getStackMachine(
  projectId: string,
  serverId: string,
  n: number,
): Promise<{ provider: CloudProvider; server: CloudServer }> {
  assertStackNumber(n);
  const provider = await getProvisioningProvider(projectId);
  const server = await getCloudMachine(provider, serverId);
  if (!listStacks(server.name, server.tags).some((s) => s.number === n)) {
    throw new ServerError(
      "Trackmania server not found on this machine",
      "CloudStackNotFound",
    );
  }
  return { provider, server };
}

export async function deleteCloudStack(
  projectId: string,
  serverId: string,
  serverNumber: number,
): Promise<ServerResponse> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(
    ["hetzner:servers:delete", `hetzner:${projectId}:admin`],
    async (session) => {
      const audit = (error?: string) =>
        logAudit(
          session.user.id,
          projectId,
          "cloud.server.stack.delete",
          { id: serverId, serverNumber },
          error,
        );
      try {
        const { provider, server } = await getStackMachine(
          projectId,
          serverId,
          serverNumber,
        );
        await runOnMachine(
          projectId,
          server,
          `docker compose -p stack-${serverNumber} -f ${STACK_DIR_SHELL}/docker-compose.yml down -v`,
        );
        await provider.setTags(
          server.id,
          withoutStackTags(server.tags, serverNumber),
        );
      } catch (error) {
        await audit(getErrorMessage(error).slice(-100));
        throw error;
      }
      await audit();
    },
  );
}

export async function cloudStackAction(
  projectId: string,
  serverId: string,
  serverNumber: number,
  action: StackAction,
): Promise<ServerResponse> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(
    ["hetzner:servers:manage", `hetzner:${projectId}:admin`],
    async (session) => {
      if (action !== "restart" && action !== "stop") {
        throw new ServerError("Invalid action", "InvalidStackAction");
      }
      const audit = (error?: string) =>
        logAudit(
          session.user.id,
          projectId,
          `cloud.server.stack.${action}`,
          { id: serverId, serverNumber },
          error,
        );
      try {
        const { server } = await getStackMachine(
          projectId,
          serverId,
          serverNumber,
        );
        const script = action === "restart" ? "restart.sh" : "down.sh";
        await runOnMachine(
          projectId,
          server,
          `${STACK_DIR_SHELL}/stack-${serverNumber}/${script}`,
        );
      } catch (error) {
        await audit(getErrorMessage(error).slice(-100));
        throw error;
      }
      await audit();
    },
  );
}
