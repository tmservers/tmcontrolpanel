import type { ControllerMachineRef } from "@/lib/controllers/definitions";
import type * as Controllers from "@/services/controllers";
import { apiGet } from "./http";

const server = (serverId: string) =>
  `/api/servers/${encodeURIComponent(serverId)}/controller`;

export const getServerController = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Controllers.getServerController> =>
  apiGet(server(serverId), undefined, { signal });

export const getServerControllerStatus = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Controllers.getServerControllerStatus> =>
  apiGet(`${server(serverId)}/status`, undefined, { signal });

export const getServerControllerLogs = (
  serverId: string,
  lines: number,
  signal?: AbortSignal,
): ReturnType<typeof Controllers.getServerControllerLogs> =>
  apiGet(`${server(serverId)}/logs`, { lines }, { signal });

export const getServerControllerSettings = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Controllers.getServerControllerSettings> =>
  apiGet(`${server(serverId)}/settings`, undefined, { signal });

export const getServerControllerPlugins = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Controllers.getServerControllerPlugins> =>
  apiGet(`${server(serverId)}/plugins`, undefined, { signal });

export const getControllerTargets = (
  serverId: string,
  machine: ControllerMachineRef,
  signal?: AbortSignal,
): ReturnType<typeof Controllers.getControllerTargets> =>
  apiGet(`${server(serverId)}/targets`, { ...machine }, { signal });
