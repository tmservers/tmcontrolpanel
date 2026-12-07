import type {
  CloudLocation,
  CloudMetrics,
  CloudServer,
  CloudServerType,
} from "@/lib/cloud/types";
import type { CloudProjectInfo } from "@/services/cloud/servers";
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
