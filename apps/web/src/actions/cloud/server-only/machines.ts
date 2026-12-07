import { getCloudProvider } from "@/lib/cloud/registry";
import type { CloudProvider, CloudServer } from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { decryptHetznerToken, encryptHetznerToken } from "@/lib/hetzner";
import { connectToSSHServer } from "@/lib/ssh";
import { ServerError } from "@/types/responses";
import "server-only";
import type { Client } from "ssh2";

// Same scheme as hetzner_servers: AES-GCM with HETZNER_KEY, stored as raw bytes
export function encryptPrivateKey(pem: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(Buffer.from(encryptHetznerToken(pem), "base64"));
}

export function decryptPrivateKey(stored: Uint8Array): Buffer {
  return Buffer.from(
    decryptHetznerToken(Buffer.from(stored).toString("base64")),
    "utf-8",
  );
}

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
  if (!server.ipv4) {
    throw new ServerError("The server has no public IP yet", "CloudServerNoIp");
  }
  const record = await getClient().cloudServers.findUnique({
    where: { projectId_externalId: { projectId, externalId: server.id } },
    select: { id: true, privateKey: true, hostKeyFingerprint: true },
  });
  if (!record?.privateKey) {
    throw new ServerError(
      "The panel has no SSH key for this server",
      "SSHPrivateKeyNotFound",
    );
  }
  return connectToSSHServer(
    server.ipv4,
    22,
    "root",
    decryptPrivateKey(record.privateKey),
    { cloudServerId: record.id, hostKeyFingerprint: record.hostKeyFingerprint },
  );
}
