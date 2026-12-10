import type { CloudStack } from "@/lib/cloud/stacks";
import type {
  CloudLocation,
  CloudMetrics,
  CloudServer,
  CloudServerType,
} from "@/lib/cloud/types";
import type { MatchEventsOverview } from "@/services/cloud/match-events";
import type { CloudPowerSchedule } from "@/services/cloud/power";
import type {
  CloudProjectInfo,
  CustomMachineAccess,
} from "@/services/cloud/servers";
import type {
  CloudLogTarget,
  CloudProvisioningStatus,
} from "@/services/cloud/stacks";
import type { ServerResponse } from "@/types/responses";
import { apiGet } from "./http";

const project = (id: string) => `/api/cloud/${encodeURIComponent(id)}`;
export const getCloudProject = (id: string) =>
  apiGet<CloudProjectInfo>(`${project(id)}/project`);
export const getCloudServers = (id: string) =>
  apiGet<CloudServer[]>(`${project(id)}/servers`);
export const getCloudServerMetrics = (
  id: string,
  serverId: string,
  start: Date,
  end?: Date,
  signal?: AbortSignal,
) =>
  apiGet<CloudMetrics>(
    `${project(id)}/servers/${encodeURIComponent(serverId)}/metrics`,
    { start: start.toISOString(), ...(end ? { end: end.toISOString() } : {}) },
    { signal },
  );
export const getCloudServerTypes = (
  id: string,
): Promise<ServerResponse<CloudServerType[]>> =>
  apiGet(`${project(id)}/server-types`);
export const getCloudLocations = (
  id: string,
): Promise<ServerResponse<CloudLocation[]>> =>
  apiGet(`${project(id)}/locations`);

export const getCloudStacks = (
  projectId: string,
  serverId: string,
  signal?: AbortSignal,
): Promise<ServerResponse<CloudStack[]>> =>
  apiGet(
    `${project(projectId)}/servers/${encodeURIComponent(serverId)}/stacks`,
    undefined,
    { signal },
  );

export const getCloudPowerSchedule = (
  projectId: string,
  serverId: string,
  signal?: AbortSignal,
): Promise<ServerResponse<CloudPowerSchedule>> =>
  apiGet(
    `${project(projectId)}/servers/${encodeURIComponent(serverId)}/power-schedule`,
    undefined,
    { signal },
  );

export const getCustomMachineAccess = (
  projectId: string,
  serverId: string,
  signal?: AbortSignal,
): Promise<ServerResponse<CustomMachineAccess>> =>
  apiGet(
    `${project(projectId)}/servers/${encodeURIComponent(serverId)}/access`,
    undefined,
    { signal },
  );

export const getCloudProvisioning = (
  projectId: string,
  serverId: string,
  panelServerId?: string,
  signal?: AbortSignal,
): Promise<ServerResponse<CloudProvisioningStatus>> =>
  apiGet(
    `${project(projectId)}/servers/${encodeURIComponent(serverId)}/provisioning`,
    panelServerId ? { panelServerId } : undefined,
    { signal },
  );

export const getCloudStackLogs = (
  projectId: string,
  serverId: string,
  serverNumber: number,
  target: CloudLogTarget,
  signal?: AbortSignal,
): Promise<ServerResponse<string>> =>
  apiGet(
    `${project(projectId)}/servers/${encodeURIComponent(serverId)}/stacks/${encodeURIComponent(String(serverNumber))}/logs`,
    { target },
    { signal },
  );

export const getMatchEvents = (projectId: string, signal?: AbortSignal) =>
  apiGet<MatchEventsOverview>(`${project(projectId)}/match-events`, undefined, {
    signal,
    dates: true,
  });
export const getMatchEventResults = (projectId: string, eventId: string) =>
  apiGet<string>(
    `${project(projectId)}/match-events/${encodeURIComponent(eventId)}/results`,
  );
