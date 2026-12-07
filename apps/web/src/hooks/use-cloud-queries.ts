import {
  getCloudLocations,
  getCloudProject,
  getCloudServerMetrics,
  getCloudServers,
  getCloudServerTypes,
} from "@/lib/api-client/cloud";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const useCloudProject = (projectId: string) =>
  useQuery({
    queryKey: queryKeys.cloud.project(projectId),
    queryFn: () => unwrap(getCloudProject(projectId), "GetCloudProjectError"),
    enabled: !!projectId,
  });
export const useCloudServers = (projectId: string) =>
  useQuery({
    queryKey: queryKeys.cloud.servers(projectId),
    queryFn: () => unwrap(getCloudServers(projectId), "GetCloudServersError"),
    enabled: !!projectId,
    refetchInterval: (query) =>
      query.state.data?.some((server) =>
        ["creating", "starting", "stopping", "rebuilding", "deleting"].includes(
          server.status,
        ),
      )
        ? 15_000
        : false,
  });
export const useCloudServerMetrics = (
  projectId: string,
  serverId: string,
  start: Date,
  end: Date | undefined,
  enabled = true,
) =>
  useQuery({
    queryKey: queryKeys.cloud.metrics(projectId, serverId, start, end),
    queryFn: ({ signal }) =>
      unwrap(
        getCloudServerMetrics(projectId, serverId, start, end, signal),
        "GetCloudServerMetricsError",
      ),
    enabled: enabled && !!projectId && !!serverId,
  });
export const useCloudServerTypes = (projectId: string) =>
  useQuery({
    queryKey: queryKeys.cloud.serverTypes(projectId),
    queryFn: () =>
      unwrap(getCloudServerTypes(projectId), "GetCloudServerTypesError"),
    staleTime: 60 * 60 * 1000,
    enabled: !!projectId,
  });
export const useCloudLocations = (projectId: string) =>
  useQuery({
    queryKey: queryKeys.cloud.locations(projectId),
    queryFn: () =>
      unwrap(getCloudLocations(projectId), "GetCloudLocationsError"),
    staleTime: 60 * 60 * 1000,
    enabled: !!projectId,
  });
