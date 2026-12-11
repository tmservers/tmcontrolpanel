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

// Root SSH to a machine in cloud_servers; own-VPS rows carry their own host and port
export async function connectToMachine(
  projectId: string,
  machineId: string,
  ipv4: string | null,
): Promise<Client> {
  const record = await getClient().cloudServers.findUnique({
    where: { projectId_externalId: { projectId, externalId: machineId } },
    select: {
      id: true,
      privateKey: true,
      hostKeyFingerprint: true,
      host: true,
      sshPort: true,
    },
  });
  const host = record?.host ?? ipv4;
  if (!host) {
    throw new ServerError("The server has no public IP yet", "CloudServerNoIp");
  }
  if (!record?.privateKey) {
    throw new ServerError(
      "The panel has no SSH key for this server",
      "SSHPrivateKeyNotFound",
    );
  }
  return connectToSSHServer(
    host,
    record.sshPort ?? 22,
    "root",
    decryptPrivateKey(record.privateKey),
    { cloudServerId: record.id, hostKeyFingerprint: record.hostKeyFingerprint },
  );
}
