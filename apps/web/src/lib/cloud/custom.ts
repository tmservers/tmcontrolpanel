import { getClient } from "@/lib/dbclient";
import { executeSSHScript } from "@/lib/ssh";
import { ServerError } from "@/types/responses";
import net from "net";
import "server-only";
import { connectToMachine } from "./machine-ssh";
import type { CloudProvider, CloudServer, CloudServerStatus } from "./types";

// Own VPS: machines are registered by hand and live only in cloud_servers. The panel never
// creates, powers off or deletes the host itself.

const PROBE_TIMEOUT_MS = 3_000;

type MachineRow = {
  externalId: string;
  host: string | null;
  sshPort: number | null;
  tags: unknown;
  createdAt: Date;
};

const machineSelect = {
  externalId: true,
  host: true,
  sshPort: true,
  tags: true,
  createdAt: true,
} as const;

// Reachable over SSH counts as running; there is no provider to ask
export function probeTcp(
  host: string,
  port: number,
  timeoutMs = PROBE_TIMEOUT_MS,
): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port, timeout: timeoutMs });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

function parseTags(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

async function toServer(row: MachineRow): Promise<CloudServer> {
  let status: CloudServerStatus = "unknown";
  if (row.host && (await probeTcp(row.host, row.sshPort ?? 22))) {
    status = "running";
  }
  return {
    id: row.externalId,
    name: row.externalId,
    status,
    ipv4: row.host,
    privateIpv4: null,
    serverType: "own",
    location: "",
    createdAt: row.createdAt.toISOString(),
    tags: parseTags(row.tags),
  };
}

function unsupported(what: string): never {
  throw new ServerError(
    `${what} is not available for your own VPS`,
    "CloudCapabilityUnsupported",
  );
}

export function createCustomProvider(projectId: string): CloudProvider {
  const db = () => getClient().cloudServers;
  const find = (id: string) =>
    db().findFirst({
      where: { projectId, externalId: id, provider: "custom", deletedAt: null },
      select: machineSelect,
    });

  return {
    kind: "custom",
    capabilities: {
      networks: false,
      volumes: false,
      databaseServers: false,
      stableIp: true,
      create: false,
      power: false,
      metrics: false,
      provisioning: "ssh",
      schedules: false,
    },

    async listServers() {
      const rows = await db().findMany({
        where: { projectId, provider: "custom", deletedAt: null },
        select: machineSelect,
        orderBy: { createdAt: "asc" },
      });
      return Promise.all(rows.map(toServer));
    },

    async getServer(id) {
      const row = await find(id);
      return row ? toServer(row) : null;
    },

    createServer: () => unsupported("Creating a machine"),

    // Unlinking only removes the panel's record; the caller deletes the row
    async deleteServer() {},

    powerOn: () => unsupported("Power on"),
    powerOff: () => unsupported("Power off"),
    reset: () => unsupported("Hard reset"),

    async reboot(id) {
      const row = await find(id);
      if (!row)
        throw new ServerError("Server not found", "CloudServerNotFound");
      const conn = await connectToMachine(projectId, id, row.host);
      try {
        // Detached and delayed, so the command returns before the connection drops
        await executeSSHScript(
          conn,
          "nohup sh -c 'sleep 2; systemctl reboot' >/dev/null 2>&1 &",
        );
      } finally {
        conn.end();
      }
    },

    async setTags(id, tags) {
      const { count } = await db().updateMany({
        where: {
          projectId,
          externalId: id,
          provider: "custom",
          deletedAt: null,
        },
        data: { tags },
      });
      if (!count)
        throw new ServerError("Server not found", "CloudServerNotFound");
    },

    async listServerTypes() {
      return [];
    },
    async listLocations() {
      return [];
    },
    getMetrics: () => unsupported("Metrics"),
    async verifyCredentials() {},
  };
}
