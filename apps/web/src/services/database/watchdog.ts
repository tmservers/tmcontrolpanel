import { doServerActionWithAuth } from "@/lib/actions";
import { isCloudProviderKind, type CloudProviderKind } from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import { hasPermissionSync } from "@/lib/utils";
import { ServerError, ServerResponse } from "@/types/responses";
import { Prisma } from "@tmcontrolpanel/db";
import {
  DEFAULT_WATCHDOG_SETTINGS,
  type WatchdogAction,
  type WatchdogSettings,
} from "@tmcontrolpanel/shared";
import "server-only";

// Unknown values count as Hetzner, the default of the column
const toProviderKind = (provider: string | null): CloudProviderKind =>
  isCloudProviderKind(provider) ? provider : "hetzner";

export const watchdogPermissions = (serverId: string) => [
  `servers:${serverId}:admin`,
  `group:servers:${serverId}:admin`,
];

// Same rule as the Hetzner server actions
export const watchdogHetznerPermissions = (projectId: string) => [
  "hetzner:servers:manage",
  `hetzner:${projectId}:admin`,
];

export const watchdogSelect = Prisma.validator<Prisma.ServerWatchdogsSelect>()({
  enabled: true,
  action: true,
  pingTimeoutSec: true,
  pingFailures: true,
  offlineSec: true,
  callbackSilenceSec: true,
  playerStallSec: true,
  maxAttempts: true,
  backoffSec: true,
  hetznerProjectId: true,
  hetznerServerId: true,
  cloudServerId: true,
  tmServerNumber: true,
});

type WatchdogRecord = Prisma.ServerWatchdogsGetPayload<{
  select: typeof watchdogSelect;
}>;

export function toWatchdogSettings(row: WatchdogRecord): WatchdogSettings {
  return { ...row, action: row.action as WatchdogAction };
}

export interface ServerWatchdog {
  settings: WatchdogSettings;
  // Projects the current user may point a recovery action at
  cloudProjects: { id: string; name: string; provider: CloudProviderKind }[];
}

export async function getServerWatchdog(
  serverId: string,
): Promise<ServerResponse<ServerWatchdog>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(
    watchdogPermissions(serverId),
    async (session) => {
      const db = getClient();
      const server = await db.servers.findFirst({
        where: { id: serverId, deletedAt: null },
        select: { id: true },
      });
      if (!server) throw new ServerError("Server not found", "NotFound");

      const [row, projects] = await Promise.all([
        db.serverWatchdogs.findUnique({
          where: { serverId },
          select: watchdogSelect,
        }),
        db.cloudProjects.findMany({
          where: { deletedAt: null },
          select: { id: true, name: true, provider: true },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        }),
      ]);
      return {
        settings: row ? toWatchdogSettings(row) : DEFAULT_WATCHDOG_SETTINGS,
        cloudProjects: projects
          .filter((project) =>
            hasPermissionSync(session, watchdogHetznerPermissions(project.id)),
          )
          .map((project) => ({
            ...project,
            provider: toProviderKind(project.provider),
          })),
      };
    },
  );
}
