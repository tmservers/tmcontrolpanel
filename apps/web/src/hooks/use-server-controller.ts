"use client";

import {
  getControllerTargets,
  getServerController,
  getServerControllerLogs,
  getServerControllerPlugins,
  getServerControllerSettings,
  getServerControllerStatus,
} from "@/lib/api-client/controllers";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import type { ControllerMachineRef } from "@/lib/controllers/definitions";
import { useQuery } from "@tanstack/react-query";

export const useServerController = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.serverController.info(serverId),
    queryFn: ({ signal }) =>
      unwrap(getServerController(serverId, signal), "GetServerControllerError"),
    enabled: !!serverId,
  });

export const useServerControllerStatus = (serverId: string, enabled: boolean) =>
  useQuery({
    queryKey: queryKeys.serverController.status(serverId),
    queryFn: ({ signal }) =>
      unwrap(
        getServerControllerStatus(serverId, signal),
        "GetServerControllerStatusError",
      ),
    enabled: !!serverId && enabled,
    refetchInterval: 30_000,
  });

export const useServerControllerLogs = (
  serverId: string,
  lines: number,
  enabled: boolean,
) =>
  useQuery({
    queryKey: queryKeys.serverController.logs(serverId, lines),
    queryFn: ({ signal }) =>
      unwrap(
        getServerControllerLogs(serverId, lines, signal),
        "GetServerControllerLogsError",
      ),
    enabled: !!serverId && enabled,
  });

export const useServerControllerSettings = (
  serverId: string,
  enabled: boolean,
) =>
  useQuery({
    queryKey: queryKeys.serverController.settings(serverId),
    queryFn: ({ signal }) =>
      unwrap(
        getServerControllerSettings(serverId, signal),
        "GetServerControllerSettingsError",
      ),
    enabled: !!serverId && enabled,
    refetchOnMount: "always",
  });

export const useServerControllerPlugins = (
  serverId: string,
  enabled: boolean,
) =>
  useQuery({
    queryKey: queryKeys.serverController.plugins(serverId),
    queryFn: ({ signal }) =>
      unwrap(
        getServerControllerPlugins(serverId, signal),
        "GetServerControllerPluginsError",
      ),
    enabled: !!serverId && enabled,
    refetchOnMount: "always",
  });

export const useControllerTargets = (
  serverId: string,
  machine: ControllerMachineRef,
  enabled: boolean,
) =>
  useQuery({
    queryKey: queryKeys.serverController.targets(serverId, machine),
    queryFn: ({ signal }) =>
      unwrap(
        getControllerTargets(serverId, machine, signal),
        "GetControllerTargetsError",
      ),
    enabled: !!serverId && enabled,
  });
