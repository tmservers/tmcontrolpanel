import type { ControllerMachineRef } from "@/lib/controllers/definitions";
import { ServerError, ServerResponse } from "@/types/responses";

// TanStack Query wants a thrown error to mark a query failed, the API client returns { data, error }
export async function unwrap<T>(
  response: Promise<ServerResponse<T>>,
  name = "ApiError",
): Promise<T> {
  const { data, error } = await response;
  if (error) {
    throw new ServerError(error, name);
  }
  return data;
}

// One place for the cache keys, so a write can invalidate the reads it affects
export const queryKeys = {
  accountDeletionImpact: () => ["account", "deletion-impact"] as const,
  hotkeySettings: () => ["account", "hotkeys"] as const,
  customDashboards: () => ["account", "dashboards"] as const,
  dashboardServers: () => ["account", "dashboard-servers"] as const,
  customDashboard: (id: string) => ["account", "dashboards", id] as const,
  dashboardShares: (id: string) =>
    ["account", "dashboards", id, "shares"] as const,
  dashboardShareCandidates: () =>
    ["account", "dashboard-share-candidates"] as const,
  pauseState: (serverId: string) =>
    ["servers", serverId, "pause-state"] as const,
  server: (serverId: string) => ["servers", serverId] as const,
  banlist: (serverId: string) => ["servers", serverId, "banlist"] as const,
  blacklist: (serverId: string) => ["servers", serverId, "blacklist"] as const,
  guestlist: (serverId: string) => ["servers", serverId, "guestlist"] as const,
  players: (serverId: string) => ["servers", serverId, "players"] as const,
  chatHistory: (serverId: string) =>
    ["servers", serverId, "chat-history"] as const,
  serverPlayerInfo: (serverId: string) =>
    ["servers", serverId, "server-player-info"] as const,
  currentMapIndex: (serverId: string) =>
    ["servers", serverId, "current-map-index"] as const,
  playerChat: (serverId: string, login: string) =>
    ["servers", serverId, "players", login, "chat"] as const,
  playerProfile: (login: string) => ["players", login, "profile"] as const,
  playerSearch: (query: string) => ["players", "search", query] as const,
  jukebox: (serverId: string) => ["servers", serverId, "jukebox"] as const,
  mapList: (serverId: string) => ["servers", serverId, "maps"] as const,
  localMaps: (serverId: string) => ["servers", serverId, "local-maps"] as const,
  scripts: (serverId: string) => ["servers", serverId, "scripts"] as const,
  palettePlugins: (serverId: string) =>
    ["servers", serverId, "plugins", "palette"] as const,
  matchSettings: (serverId: string) =>
    ["servers", serverId, "match-settings"] as const,
  settings: (serverId: string) => ["servers", serverId, "settings"] as const,
  uiModules: (serverId: string) => ["servers", serverId, "ui-modules"] as const,
  serverPlugin: (serverId: string) =>
    ["servers", serverId, "server-plugin"] as const,
  ecmApiKey: (serverId: string) =>
    ["servers", serverId, "ecm", "api-key"] as const,
  serverApiKeys: (serverId: string) =>
    ["servers", serverId, "api-keys"] as const,
  groupApiKeys: (groupId: string) => ["groups", groupId, "api-keys"] as const,
  scheduledTasks: (serverId: string) =>
    ["servers", serverId, "scheduled-tasks"] as const,
  serverWebhooks: (serverId: string) =>
    ["servers", serverId, "webhooks"] as const,
  groupWebhooks: (groupId: string) => ["groups", groupId, "webhooks"] as const,
  serverWatchdog: (serverId: string) =>
    ["servers", serverId, "watchdog"] as const,
  serverController: {
    all: (serverId: string) => ["servers", serverId, "controller"] as const,
    info: (serverId: string) =>
      ["servers", serverId, "controller", "info"] as const,
    status: (serverId: string) =>
      ["servers", serverId, "controller", "status"] as const,
    logs: (serverId: string, lines: number) =>
      ["servers", serverId, "controller", "logs", lines] as const,
    settings: (serverId: string) =>
      ["servers", serverId, "controller", "settings"] as const,
    plugins: (serverId: string) =>
      ["servers", serverId, "controller", "plugins"] as const,
    targets: (serverId: string, machine: ControllerMachineRef) =>
      [
        "servers",
        serverId,
        "controller",
        "targets",
        machine?.projectId ?? null,
        machine?.machineId ?? null,
      ] as const,
  },
  serverStatusPage: (serverId: string) =>
    ["servers", serverId, "status-page"] as const,
  publicStatus: (slug: string) => ["public-status", slug] as const,
  serverSnapshots: (serverId: string) =>
    ["servers", serverId, "snapshots"] as const,
  serverSnapshot: (serverId: string, snapshotId: string) =>
    ["servers", serverId, "snapshots", "detail", snapshotId] as const,
  serverSnapshotDiff: (serverId: string, from: string, to: string) =>
    ["servers", serverId, "snapshots", "diff", from, to] as const,
  snapshotCloneTargets: (serverId: string) =>
    ["servers", serverId, "snapshots", "clone-targets"] as const,
  snapshotClonePreview: (serverId: string, snapshot: string, target: string) =>
    [
      "servers",
      serverId,
      "snapshots",
      "clone-preview",
      snapshot,
      target,
    ] as const,
  scriptName: (serverId: string) =>
    ["servers", serverId, "script-name"] as const,
  modeScript: (serverId: string) =>
    ["servers", serverId, "mode-script"] as const,
  webhookDeliveries: (webhookId: string) =>
    ["webhooks", webhookId, "deliveries"] as const,
  codriverServer: (serverId: string) =>
    ["servers", serverId, "codriver"] as const,
  codriverChat: (serverId: string) =>
    ["servers", serverId, "codriver", "chat"] as const,
  codriverUsage: (serverId?: string) =>
    ["codriver", "usage", serverId ?? "panel"] as const,
  codriverPanel: ["codriver", "panel"] as const,
  adminMetrics: ["admin", "metrics"] as const,
  codriverAccess: (serverId: string, login: string) =>
    ["codriver", "access", serverId, login] as const,
  map: (uid: string) => ["maps", uid] as const,
  notifications: ["notifications"] as const,
  rolesMinimal: ["roles", "minimal"] as const,
  serversMinimal: ["servers", "minimal"] as const,
  users: (field: string, ids: string[]) => ["users", field, ...ids] as const,
  displayNames: (logins: string[]) => ["displayNames", ...logins] as const,
  hetzner: (projectId: string, what: string) =>
    ["hetzner", projectId, what] as const,
  cloud: {
    matchEvents: (projectId: string) =>
      ["cloud", projectId, "match-events"] as const,
    project: (projectId: string) => ["cloud", projectId, "project"] as const,
    servers: (projectId: string) => ["cloud", projectId, "servers"] as const,
    metrics: (
      projectId: string,
      serverId: string,
      start: Date,
      end: Date | undefined,
    ) =>
      [
        "cloud",
        projectId,
        "servers",
        serverId,
        "metrics",
        start.toISOString(),
        end?.toISOString(),
      ] as const,
    stacks: (projectId: string, serverId: string) =>
      ["cloud", projectId, "servers", serverId, "stacks"] as const,
    access: (projectId: string, serverId: string) =>
      ["cloud", projectId, "servers", serverId, "access"] as const,
    powerSchedule: (projectId: string, serverId: string) =>
      ["cloud", projectId, "servers", serverId, "power-schedule"] as const,
    // Outside "servers", so refreshing the list doesn't rerun the checks
    provisioning: (
      projectId: string,
      serverId: string,
      panelServerId?: string,
    ) =>
      [
        "cloud",
        projectId,
        "servers",
        serverId,
        "provisioning",
        panelServerId,
      ] as const,
    stackLogs: (
      projectId: string,
      serverId: string,
      serverNumber: number,
      target: string,
    ) =>
      [
        "cloud",
        projectId,
        "servers",
        serverId,
        "stacks",
        serverNumber,
        "logs",
        target,
      ] as const,
    serverTypes: (projectId: string) =>
      ["cloud", projectId, "server-types"] as const,
    locations: (projectId: string) =>
      ["cloud", projectId, "locations"] as const,
  },
  tmeventsStatus: () => ["tmevents", "status"] as const,
  tmeventsEvents: () => ["tmevents", "events"] as const,
  tmeventsEvent: (eventId: string) => ["tmevents", "events", eventId] as const,
  dashboard: (what: "cloud" | "activity" | "admin") =>
    ["dashboard", what] as const,
  club: (clubId: number, what: string, ...rest: (string | number)[]) =>
    ["nadeo", "clubs", clubId, what, ...rest] as const,
  paginated: (
    endpoint: string,
    pagination: { pageIndex: number; pageSize: number },
    sorting: { field: string; order: string },
    filter: string,
    query: Record<string, string> = {},
  ) => ["paginated", endpoint, pagination, sorting, filter, query] as const,
};
