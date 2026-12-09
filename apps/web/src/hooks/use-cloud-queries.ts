import {
  getCloudLocations,
  getCloudPowerSchedule,
  getCloudProject,
  getCloudProvisioning,
  getCloudServerMetrics,
  getCloudServers,
  getCloudServerTypes,
  getCloudStackLogs,
  getCloudStacks,
  getCustomMachineAccess,
  getMatchEvents,
} from "@/lib/api-client/cloud";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import type { CloudLogTarget } from "@/services/cloud/stacks";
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

export const useCloudStacks = (
  projectId: string,
  serverId: string,
  enabled = true,
) =>
  useQuery({
    queryKey: queryKeys.cloud.stacks(projectId, serverId),
    queryFn: ({ signal }) =>
      unwrap(
        getCloudStacks(projectId, serverId, signal),
        "GetCloudStacksError",
      ),
    enabled: enabled && !!projectId && !!serverId,
  });

export const useCloudPowerSchedule = (projectId: string, serverId: string) =>
  useQuery({
    queryKey: queryKeys.cloud.powerSchedule(projectId, serverId),
    queryFn: ({ signal }) =>
      unwrap(
        getCloudPowerSchedule(projectId, serverId, signal),
        "GetCloudPowerScheduleError",
      ),
    enabled: !!projectId && !!serverId,
  });

export const useCustomMachineAccess = (projectId: string, serverId: string) =>
  useQuery({
    queryKey: queryKeys.cloud.access(projectId, serverId),
    queryFn: ({ signal }) =>
      unwrap(
        getCustomMachineAccess(projectId, serverId, signal),
        "GetCustomMachineAccessError",
      ),
    enabled: !!projectId && !!serverId,
  });

export const useCloudProvisioning = (
  projectId: string,
  serverId: string | undefined,
  panelServerId?: string,
) =>
  useQuery({
    queryKey: queryKeys.cloud.provisioning(
      projectId,
      serverId ?? "",
      panelServerId,
    ),
    queryFn: ({ signal }) =>
      unwrap(
        getCloudProvisioning(projectId, serverId!, panelServerId, signal),
        "GetCloudProvisioningError",
      ),
    enabled: !!projectId && !!serverId,
    refetchInterval: (query) =>
      query.state.data?.stage !== "connected" &&
      query.state.data?.stage !== "failed"
        ? 5000
        : false,
  });

export const useCloudStackLogs = (
  projectId: string,
  serverId: string,
  serverNumber: number,
  target: CloudLogTarget,
  enabled = true,
) =>
  useQuery({
    queryKey: queryKeys.cloud.stackLogs(
      projectId,
      serverId,
      serverNumber,
      target,
    ),
    queryFn: ({ signal }) =>
      unwrap(
        getCloudStackLogs(projectId, serverId, serverNumber, target, signal),
        "GetCloudStackLogsError",
      ),
    enabled: enabled && !!projectId && !!serverId,
    staleTime: 0,
  });

// The scheduler moves events along every minute
export const useMatchEvents = (projectId: string) =>
  useQuery({
    queryKey: queryKeys.cloud.matchEvents(projectId),
    queryFn: ({ signal }) =>
      unwrap(getMatchEvents(projectId, signal), "GetMatchEventsError"),
    enabled: !!projectId,
    refetchInterval: 20_000,
  });
