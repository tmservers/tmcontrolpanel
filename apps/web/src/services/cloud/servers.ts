import { doServerActionWithAuth } from "@/lib/actions";
import { getCloudProvider } from "@/lib/cloud/registry";
import { MIN_SERVER_MEMORY_GB } from "@/lib/cloud/stacks";
import type {
  CloudCapabilities,
  CloudLocation,
  CloudMetrics,
  CloudProviderKind,
  CloudServer,
  CloudServerType,
} from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import {
  getKeyCloudLocations,
  getKeyCloudServerTypes,
  getRedisClient,
} from "@/lib/redis";
import { assertResourceId } from "@/lib/resource-id";
import { hasPermissionSync } from "@/lib/utils";
import { ServerError, type ServerResponse } from "@/types/responses";
import type { Session } from "next-auth";
import "server-only";

const CACHE_SECONDS = 60 * 60 * 24;

// Provider server ids: Hetzner numbers or Lightsail instance names
const SERVER_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;

export function assertCloudServerId(id: string): void {
  if (typeof id !== "string" || !SERVER_ID.test(id)) {
    throw new ServerError("Invalid server id", "InvalidCloudServerId");
  }
}

export const viewPermissions = (projectId: string) => [
  "hetzner:servers:view",
  `hetzner:${projectId}:moderator`,
  `hetzner:${projectId}:admin`,
];

export interface CloudProjectInfo {
  id: string;
  name: string;
  provider: CloudProviderKind;
  region: string | null;
  capabilities: CloudCapabilities;
}

// Provisioning keeps credentials in tags; only project staff with manage rights may read them
export function canReadCredentials(
  session: Session,
  projectId: string,
): boolean {
  return hasPermissionSync(
    session,
    [
      "hetzner:servers:create",
      "hetzner:servers:manage",
      "hetzner:id:moderator",
      "hetzner:id:admin",
    ],
    projectId,
  );
}

function withoutCredentialTags(server: CloudServer): CloudServer {
  return {
    ...server,
    tags: Object.fromEntries(
      Object.entries(server.tags).filter(([key]) => !/password/i.test(key)),
    ),
  };
}

export async function getCloudProjectInfo(
  projectId: string,
): Promise<ServerResponse<CloudProjectInfo>> {
  assertResourceId(projectId);
  return doServerActionWithAuth(viewPermissions(projectId), async () => {
    const project = await getClient().cloudProjects.findUnique({
      where: { id: projectId, deletedAt: null },
      select: { id: true, name: true, region: true },
    });
    if (!project) {
      throw new ServerError("Project not found", "CloudProjectNotFound");
    }
    const provider = await getCloudProvider(projectId);
    return {
      ...project,
      provider: provider.kind,
      capabilities: provider.capabilities,
    };
  });
}

export async function getCloudServers(
  projectId: string,
): Promise<ServerResponse<CloudServer[]>> {
  assertResourceId(projectId);
  return doServerActionWithAuth(viewPermissions(projectId), async (session) => {
    const provider = await getCloudProvider(projectId);
    const servers = await provider.listServers();
    const sorted = [...servers].sort((a, b) => a.name.localeCompare(b.name));
    return canReadCredentials(session, projectId)
      ? sorted
      : sorted.map(withoutCredentialTags);
  });
}

export async function getCloudServerMetrics(
  projectId: string,
  serverId: string,
  start: Date,
  end: Date = new Date(),
): Promise<ServerResponse<CloudMetrics>> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(viewPermissions(projectId), async () => {
    if (start >= end) {
      throw new ServerError("Start must be before end", "InvalidRange");
    }
    const provider = await getCloudProvider(projectId);
    return provider.getMetrics(serverId, start, end);
  });
}

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const redis = await getRedisClient();
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit) as T;
  const value = await load();
  await redis.set(key, JSON.stringify(value), "EX", CACHE_SECONDS);
  return value;
}

// Callers check permissions first
export async function loadCloudServerTypes(
  projectId: string,
): Promise<CloudServerType[]> {
  const types = await cached(getKeyCloudServerTypes(projectId), async () =>
    (await getCloudProvider(projectId)).listServerTypes(),
  );
  // Applied after the cache too, so lists cached before the minimum don't offer small plans
  return types.filter((type) => type.memoryGb >= MIN_SERVER_MEMORY_GB);
}

export async function getCloudServerTypes(
  projectId: string,
): Promise<ServerResponse<CloudServerType[]>> {
  assertResourceId(projectId);
  return doServerActionWithAuth(
    [...viewPermissions(projectId), "hetzner:servers:create"],
    () => loadCloudServerTypes(projectId),
  );
}

export async function getCloudLocations(
  projectId: string,
): Promise<ServerResponse<CloudLocation[]>> {
  assertResourceId(projectId);
  return doServerActionWithAuth(
    [...viewPermissions(projectId), "hetzner:servers:create"],
    async () =>
      cached(getKeyCloudLocations(projectId), async () =>
        (await getCloudProvider(projectId)).listLocations(),
      ),
  );
}

export interface CustomMachineAccess {
  publicKey: string;
  host: string;
  sshPort: number;
  hostKeyFingerprint: string | null;
}

// What a user needs to grant the panel access to their own VPS; the public key is not secret
export async function getCustomMachineAccess(
  projectId: string,
  serverId: string,
): Promise<ServerResponse<CustomMachineAccess>> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(
    ["hetzner:servers:create", `hetzner:${projectId}:admin`],
    async () => {
      const record = await getClient().cloudServers.findFirst({
        where: {
          projectId,
          externalId: serverId,
          provider: "custom",
          deletedAt: null,
        },
        select: {
          publicKey: true,
          host: true,
          sshPort: true,
          hostKeyFingerprint: true,
        },
      });
      if (!record?.publicKey || !record.host) {
        throw new ServerError("Server not found", "CloudServerNotFound");
      }
      return {
        publicKey: record.publicKey,
        host: record.host,
        sshPort: record.sshPort ?? 22,
        hostKeyFingerprint: record.hostKeyFingerprint,
      };
    },
  );
}
