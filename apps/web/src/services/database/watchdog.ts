import { doServerActionWithAuth } from "@/lib/actions";
import { requirePermission, type Actor } from "@/lib/actor";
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
  type WebhookEventType,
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
  cloudServerId: true,
  tmServerNumber: true,
});

type WatchdogRecord = Prisma.ServerWatchdogsGetPayload<{
  select: typeof watchdogSelect;
}>;

export function toWatchdogSettings(row: WatchdogRecord): WatchdogSettings {
  return { ...row, action: row.action as WatchdogAction };
}

async function loadWatchdogSettings(
  serverId: string,
): Promise<WatchdogSettings> {
  const db = getClient();
  const server = await db.servers.findFirst({
    where: { id: serverId, deletedAt: null },
    select: { watchdog: { select: watchdogSelect } },
  });
  if (!server) throw new ServerError("Server not found", "NotFound");
  return server.watchdog
    ? toWatchdogSettings(server.watchdog)
    : DEFAULT_WATCHDOG_SETTINGS;
}

export async function getWatchdogSettingsAs(
  actor: Actor,
  serverId: string,
): Promise<WatchdogSettings> {
  requirePermission(actor, watchdogPermissions(serverId));
  return loadWatchdogSettings(serverId);
}

export interface WatchdogEvent {
  id: string;
  type: Extract<WebhookEventType, `watchdog.${string}`>;
  occurredAt: string;
  data: Record<string, unknown>;
}

export interface WatchdogEventLog {
  enabled: boolean;
  // Always true: events are stored by the GBX service whether or not a webhook subscribes
  recorded: boolean;
  events: WatchdogEvent[];
}

// Recent watchdog events from the stored history, newest first
export async function getWatchdogEventsAs(
  actor: Actor,
  serverId: string,
  limit: number,
): Promise<WatchdogEventLog> {
  requirePermission(actor, watchdogPermissions(serverId));
  const [settings, rows] = await Promise.all([
    loadWatchdogSettings(serverId),
    getClient().watchdogEvents.findMany({
      where: { serverId },
      select: { id: true, type: true, data: true, createdAt: true },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: limit,
    }),
  ]);
  return {
    enabled: settings.enabled,
    recorded: true,
    events: rows.map((row) => ({
      id: row.id,
      type: row.type as WatchdogEvent["type"],
      occurredAt: row.createdAt.toISOString(),
      data:
        row.data && typeof row.data === "object" && !Array.isArray(row.data)
          ? (row.data as Record<string, unknown>)
          : {},
    })),
  };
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
      const [settings, projects] = await Promise.all([
        loadWatchdogSettings(serverId),
        getClient().cloudProjects.findMany({
          where: { deletedAt: null },
          select: { id: true, name: true, provider: true },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        }),
      ]);
      return {
        settings,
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
