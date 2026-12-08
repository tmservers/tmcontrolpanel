import { connectToMachine } from "@/lib/cloud/machine-ssh";
import { getCloudProvider } from "@/lib/cloud/registry";
import type { CloudProvider, CloudServer } from "@/lib/cloud/types";
import { ServerError } from "@/types/responses";
import "server-only";
import type { Client } from "ssh2";

export { decryptPrivateKey, encryptPrivateKey } from "@/lib/cloud/machine-ssh";

// Hetzner keeps its own setup flow until its machines move to cloud_servers
export async function getProvisioningProvider(
  projectId: string,
): Promise<CloudProvider> {
  const provider = await getCloudProvider(projectId);
  if (provider.kind === "hetzner") {
    throw new ServerError(
      "Hetzner projects use the Hetzner setup",
      "CloudProviderMismatch",
    );
  }
  return provider;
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
  return connectToMachine(projectId, server.id, server.ipv4);
}
