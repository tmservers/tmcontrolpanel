import { connectToMachine } from "@/lib/cloud/machine-ssh";
import { getCloudProvider } from "@/lib/cloud/registry";
import type { CloudProvider, CloudServer } from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { ServerError } from "@/types/responses";
import "server-only";
import type { Client } from "ssh2";
import { getDBHetznerServer } from "../../database/server-only/hetzner-servers";

export { decryptPrivateKey, encryptPrivateKey } from "@/lib/cloud/machine-ssh";

// Every provider provisions through the layer; Hetzner's page keeps its own advanced setup too
export async function getProvisioningProvider(
  projectId: string,
): Promise<CloudProvider> {
  return getCloudProvider(projectId);
}

export async function getCloudMachine(
  provider: CloudProvider,
  serverId: string,
): Promise<CloudServer> {
  // The project's credentials scope the lookup, so a found server belongs to the project
  const server = await provider.getServer(serverId);
  if (!server) {
    throw new ServerError("Server not found", "CloudServerNotFound");
  }
  return server;
}

// Root SSH session on a provisioned machine, pinned to its first-seen host key
export async function connectToCloudMachine(
  projectId: string,
  server: CloudServer,
): Promise<Client> {
  await adoptHetznerKey(projectId, server.id);
  return connectToMachine(projectId, server.id, server.ipv4);
}

// Hetzner machines set up by an older panel only have a hetzner_servers row; copy it first
async function adoptHetznerKey(projectId: string, serverId: string) {
  if (!/^\d+$/.test(serverId)) return;
  const db = getClient();
  const known = await db.cloudServers.findUnique({
    where: { projectId_externalId: { projectId, externalId: serverId } },
    select: { id: true },
  });
  if (known) return;
  const project = await db.cloudProjects.findFirst({
    where: { id: projectId, deletedAt: null },
    select: { provider: true },
  });
  if ((project?.provider ?? "hetzner") !== "hetzner") return;
  await getDBHetznerServer(projectId, Number(serverId));
}
