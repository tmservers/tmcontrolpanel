import { getHetznerServer } from "@/actions/hetzner/util";
import { getClient } from "@/lib/dbclient";
import { decryptHetznerToken, encryptHetznerToken } from "@/lib/hetzner";
import "server-only";

// SSH key record of a Hetzner machine. It lives in cloud_servers; rows still in the old
// hetzner_servers table are copied over on first use.
export interface HetznerMachineRecord {
  cloudServerId: string;
  hetznerId: number;
  publicKey: string | null;
  privateKey: Buffer | null;
  hostKeyFingerprint: string | null;
}

const decrypt = (key: Uint8Array | null): Buffer | null =>
  key
    ? Buffer.from(
        decryptHetznerToken(Buffer.from(key).toString("base64")),
        "utf-8",
      )
    : null;

const encrypt = (pem: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(Buffer.from(encryptHetznerToken(pem), "base64"));

const cloudKey = (projectId: string, hetznerId: number) => ({
  projectId_externalId: { projectId, externalId: String(hetznerId) },
});

export async function getDBHetznerServer(
  projectId: string,
  hetznerId: number,
): Promise<HetznerMachineRecord | null> {
  const db = getClient();
  let row = await db.cloudServers.findFirst({
    where: {
      projectId,
      provider: "hetzner",
      externalId: String(hetznerId),
      deletedAt: null,
    },
  });

  if (!row) {
    const legacy = await db.hetznerServers.findFirst({
      where: { hetznerId, deletedAt: null },
    });
    if (!legacy) return null;
    // Hetzner ids are global; only the project whose token sees the machine may claim its key
    await getHetznerServer(projectId, hetznerId);
    row = await db.cloudServers.upsert({
      where: cloudKey(projectId, hetznerId),
      create: {
        projectId,
        provider: "hetzner",
        externalId: String(hetznerId),
        publicKey: legacy.publicKey,
        privateKey: legacy.privateKey,
        hostKeyFingerprint: legacy.hostKeyFingerprint,
      },
      update: {},
    });
  }

  return {
    cloudServerId: row.id,
    hetznerId,
    publicKey: row.publicKey,
    privateKey: decrypt(row.privateKey),
    hostKeyFingerprint: row.hostKeyFingerprint,
  };
}

export async function createDBHetznerServer(
  projectId: string,
  server: { hetznerId: number; publicKey: string; privateKey: string },
): Promise<void> {
  const db = getClient();
  const privateKey = encrypt(server.privateKey);
  await db.cloudServers.create({
    data: {
      projectId,
      provider: "hetzner",
      externalId: String(server.hetznerId),
      publicKey: server.publicKey,
      privateKey,
    },
  });
  // Also kept in the old table so a rollback to an older panel can still reach new machines
  await db.hetznerServers.create({
    data: {
      hetznerId: server.hetznerId,
      publicKey: server.publicKey,
      privateKey,
    },
  });
}

export async function deleteDBHetznerServer(
  projectId: string,
  hetznerId: number,
): Promise<void> {
  const db = getClient();
  await db.cloudServers.deleteMany({
    where: { projectId, provider: "hetzner", externalId: String(hetznerId) },
  });
  await db.hetznerServers.deleteMany({ where: { hetznerId } });
  await db.serverControllers.deleteMany({
    where: { projectId, cloudServerId: String(hetznerId) },
  });
}
