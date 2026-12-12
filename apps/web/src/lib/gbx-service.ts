import {
  deliverServerEvent,
  encodeServerLifecycleEvent,
  internalPaths,
  SERVER_EVENTS_CHANNEL,
  type ChatConfig,
  type ChatConfigResult,
  type ChatMessageBody,
  type ClusterOverview,
  type CommandBody,
  type CommandResult,
  type GbxCallBody,
  type LiveSnapshot,
  type MapsChangeResult,
  type MetricsOverview,
  type PanelEventBody,
  type PluginCommandBody,
  type PluginEventBody,
  type PointsBody,
  type ServerClient,
  type ServerLifecycleEvent,
  type UiModuleOverride,
  type UiModulesApplyResult,
  type UiModulesState,
  type WatchdogAcknowledgeResult,
  type WebhookTestBody,
  type WebhookTestResult,
} from "@tmcontrolpanel/shared";
import "server-only";
import config from "./config";
import { logger } from "./logger";
import { getRedisClient } from "./redis";
import { reportException } from "./sentry/report";
import {
  LONG_TIMEOUT_MS,
  serviceRequest,
  type HttpMethod,
} from "./service-request";
import { getErrorMessage } from "./utils";

// Client for the internal API of the GBX service, which owns all dedicated server connections

type GbxCall = [method: string, ...params: unknown[]];

function request<T>(
  method: HttpMethod,
  path: string,
  body?: unknown,
  options: { timeoutMs?: number } = {},
): Promise<T> {
  const meta = { type: "gbx", module: "gbx-service", function: "request" };
  return serviceRequest<T>(method, path, body, {
    baseUrl: config.GBX_SERVICE.URL,
    token: config.GBX_SERVICE.TOKEN,
    log: { error: (obj, msg) => logger.error({ meta, ...obj }, msg) },
    ...options,
  });
}

export interface GbxClient {
  call<T = any>(method: string, ...params: unknown[]): Promise<T>;
  multicall<T extends unknown[] = any[]>(calls: GbxCall[]): Promise<T>;
}

// Plain dedicated server calls, limited to the service's passthrough allowlist
export function getGbxClient(serverId: string): GbxClient {
  return {
    call: (method, ...params) =>
      request("POST", internalPaths.gbxCall(serverId), {
        method,
        params,
      } satisfies GbxCallBody),
    multicall: (calls) =>
      request("POST", internalPaths.gbxMulticall(serverId), {
        calls: calls.map(([method, ...params]) => ({ method, params })),
      }),
  };
}

// Commands that also update live state, plugins or chat announcements in the service
export const gbxService = {
  clusterOverview: () => request<ClusterOverview>("GET", "/internal/cluster"),
  metrics: () => request<MetricsOverview>("GET", "/internal/metrics"),
  moveServer: (id: string, workerId: string) =>
    request<null>(
      "POST",
      `/internal/cluster/servers/${encodeURIComponent(id)}/move`,
      { workerId },
    ),
  claimServer: (id: string, workerId?: string) =>
    request<null>(
      "POST",
      `/internal/cluster/servers/${encodeURIComponent(id)}/claim`,
      { workerId },
    ),
  holdServer: (id: string) =>
    request<null>(
      "POST",
      `/internal/cluster/servers/${encodeURIComponent(id)}/hold`,
    ),
  unholdServer: (id: string) =>
    request<null>(
      "POST",
      `/internal/cluster/servers/${encodeURIComponent(id)}/unhold`,
    ),
  restartWorker: (workerId: string) =>
    request<null>(
      "POST",
      `/internal/cluster/workers/${encodeURIComponent(workerId)}/restart`,
    ),

  serverStatus: (serverId: string) =>
    request<ServerClient>("GET", internalPaths.server(serverId)),
  liveSnapshot: (serverId: string) =>
    request<LiveSnapshot>("GET", internalPaths.live(serverId)),

  executeCommand: (serverId: string, body: CommandBody) =>
    request<CommandResult>("POST", internalPaths.command(serverId), body, {
      timeoutMs: LONG_TIMEOUT_MS,
    }),
  reconnect: (serverId: string) =>
    request<{ connected: boolean }>(
      "POST",
      internalPaths.reconnect(serverId),
      undefined,
      {
        timeoutMs: LONG_TIMEOUT_MS,
      },
    ),
  stopReconnect: (serverId: string) =>
    request<null>("POST", internalPaths.stopReconnect(serverId)),
  disconnect: (serverId: string) =>
    request<null>("POST", internalPaths.disconnect(serverId)),
  acknowledgeWatchdog: (serverId: string) =>
    request<WatchdogAcknowledgeResult>(
      "POST",
      internalPaths.watchdogAcknowledge(serverId),
    ),
  reloadPlugins: (serverId: string) =>
    request<null>("POST", internalPaths.reloadPlugins(serverId), undefined, {
      timeoutMs: LONG_TIMEOUT_MS,
    }),

  // Publishes a panel event (webhooks) through the server's owning worker
  emitEvent: (serverId: string, event: PanelEventBody) =>
    request<null>(
      "POST",
      `/internal/servers/${encodeURIComponent(serverId)}/events`,
      event,
    ),
  testWebhook: (webhookId: string, server?: WebhookTestBody["server"]) =>
    request<WebhookTestResult>(
      "POST",
      `/internal/webhooks/${encodeURIComponent(webhookId)}/test`,
      { server } satisfies WebhookTestBody,
    ),

  // Delivered to the server's plugins as "<source>:<name>"
  emitPluginEvent: (serverId: string, event: PluginEventBody) =>
    request<null>("POST", internalPaths.pluginEvent(serverId), event),

  // Runs an installed plugin's chat command as `login`; handled is false when it isn't loaded
  runPluginCommand: (serverId: string, body: PluginCommandBody) =>
    request<{ handled: boolean }>(
      "POST",
      internalPaths.pluginCommand(serverId),
      body,
      { timeoutMs: LONG_TIMEOUT_MS },
    ),

  sendChat: (
    serverId: string,
    message: string,
    login?: string,
    author?: ChatMessageBody["author"],
  ) =>
    request<null>("POST", internalPaths.chat(serverId), {
      message,
      login,
      author,
    }),
  applyChatConfig: (serverId: string, chatConfig: ChatConfig) =>
    request<ChatConfigResult>(
      "PUT",
      internalPaths.chatConfig(serverId),
      chatConfig,
    ),

  setScriptName: (serverId: string, script: string) =>
    request<null>("POST", internalPaths.script(serverId), { script }),
  loadMatchSettings: (serverId: string, filename: string) =>
    request<null>(
      "POST",
      internalPaths.matchSettings(serverId),
      { filename },
      { timeoutMs: LONG_TIMEOUT_MS },
    ),
  setScriptSettings: (
    serverId: string,
    settings: Record<string, string | number | boolean>,
  ) =>
    request<null>("PUT", internalPaths.scriptSettings(serverId), { settings }),
  setPaused: (serverId: string, paused: boolean) =>
    request<null>("POST", internalPaths.pause(serverId), { paused }),

  getUiModules: (serverId: string) =>
    request<UiModulesState>("GET", internalPaths.uiModules(serverId)),
  applyUiModules: (
    serverId: string,
    script: string,
    modules: UiModuleOverride[],
  ) =>
    request<UiModulesApplyResult>("PUT", internalPaths.uiModules(serverId), {
      script,
      modules,
    }),
  resetUiModules: (serverId: string, script: string, ids: string[]) =>
    request<UiModulesApplyResult>(
      "POST",
      internalPaths.uiModulesReset(serverId),
      { script, ids },
    ),

  clearControllerUi: (serverId: string) =>
    request<null>("POST", internalPaths.clearControllerUi(serverId)),

  // Changing a long map list makes the game server load every file, so these get the long limit
  addMaps: (serverId: string, filenames: string[]) =>
    request<MapsChangeResult>(
      "POST",
      internalPaths.maps(serverId),
      { filenames },
      { timeoutMs: LONG_TIMEOUT_MS },
    ),
  removeMaps: (serverId: string, filenames: string[]) =>
    request<MapsChangeResult>(
      "POST",
      internalPaths.mapsRemove(serverId),
      { filenames },
      { timeoutMs: LONG_TIMEOUT_MS },
    ),
  reorderMaps: (serverId: string, filenames: string[]) =>
    request<MapsChangeResult>(
      "PUT",
      internalPaths.mapsOrder(serverId),
      { filenames },
      { timeoutMs: LONG_TIMEOUT_MS },
    ),

  setPlayerPoints: (
    serverId: string,
    login: string,
    type: PointsBody["type"],
    points: number,
  ) =>
    request<null>("PUT", internalPaths.playerPoints(serverId, login), {
      type,
      points,
    }),
  setTeamPoints: (
    serverId: string,
    teamId: number,
    type: PointsBody["type"],
    points: number,
  ) =>
    request<null>("PUT", internalPaths.teamPoints(serverId, teamId), {
      type,
      points,
    }),
};

// Tells the service a server row changed. The database write already succeeded, so this never throws.
// HTTP applies the change before the caller continues; if that call fails the event goes out on the
// Redis channel the service subscribes to. A service that is down reads the database when it starts.
export async function publishServerEvent(event: ServerLifecycleEvent) {
  const { deliveredBy, failures } = await deliverServerEvent(event, [
    {
      name: "http",
      send: async (e) => {
        await request<null>("POST", internalPaths.serverEvents, e);
      },
    },
    {
      name: "redis",
      send: async (e) => {
        const redis = await getRedisClient();
        await redis.publish(
          SERVER_EVENTS_CHANNEL,
          encodeServerLifecycleEvent(e),
        );
      },
    },
  ]);

  if (failures.length === 0) return;

  const meta = {
    type: "gbx",
    module: "gbx-service",
    function: "publishServerEvent",
  };
  // Errors don't serialize inside nested objects, so log their messages
  const reasons = failures.map((f) => ({
    transport: f.transport,
    error: getErrorMessage(f.error),
  }));
  if (deliveredBy) {
    logger.warn(
      { meta, event, deliveredBy, failures: reasons },
      "GBX service request failed, event delivered over Redis instead",
    );
    return;
  }

  logger.error(
    { meta, event, failures: reasons },
    "Failed to notify the GBX service, it stays out of date until it restarts",
  );
  reportException(failures[0].error, meta);
}
