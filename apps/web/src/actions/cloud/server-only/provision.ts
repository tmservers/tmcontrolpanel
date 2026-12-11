import {
  MIN_SERVER_MEMORY_GB,
  dediCredentials,
  generateStackCredentials,
  localControllerDatabase,
  stackPorts,
  stackTags,
  type StackCredentials,
} from "@/lib/cloud/stacks";
import {
  TRACKMANIA_PORTS,
  type CloudProvider,
  type CloudServer,
} from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import type { controllerForProvisioning } from "@/lib/hetzner-controller";
import { logger } from "@/lib/logger";
import { dediTemplate } from "@/lib/provisioning-templates";
import { generateSSHKeyPair } from "@/lib/ssh";
import { ServerError } from "@/types/responses";
import "server-only";
import { forgetControllers } from "./controllers";
import { encryptPrivateKey } from "./machines";
import { forgetRecentlyCreated } from "./panel-target";

export interface ProvisionInput {
  name: string;
  serverType: string;
  location: string;
  sshKeyIds?: string[];
  dediLogin: string;
  dediPassword: string;
  roomPassword?: string;
}

export interface ProvisionedMachine {
  // Id of the cloud_servers row
  recordId: string;
  server: CloudServer;
  ports: ReturnType<typeof stackPorts>;
  credentials: StackCredentials;
}

// Creates a machine with one Trackmania server. Callers check permissions and write the audit log.
// On failure nothing is left behind, except when the process dies halfway.
export async function provisionMachine(
  projectId: string,
  provider: CloudProvider,
  input: ProvisionInput,
  controller?: ReturnType<typeof controllerForProvisioning>,
): Promise<ProvisionedMachine> {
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
      extraSshKeyIds: provider.kind === "hetzner" ? input.sshKeyIds : undefined,
      tags: {
        type: "dedi",
        ...stackTags(0, credentials, controller?.type),
      },
      ports: TRACKMANIA_PORTS,
    });
  } catch (error) {
    await db.cloudServers.deleteMany({ where: { id: record.id } });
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
    throw error;
  }
  if (provider.kind === "hetzner") {
    await keepHetznerRollbackKey(server.id, keys.publicKey, record.privateKey);
  }
  return { recordId: record.id, server, ports, credentials };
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

// Deletes a machine, its key pair and static IP at the provider, then the panel's record of it
export async function destroyMachine(
  projectId: string,
  provider: CloudProvider,
  serverId: string,
): Promise<void> {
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
  await forgetControllers(projectId, serverId);
  await forgetRecentlyCreated(projectId, serverId).catch(() => undefined);
}
