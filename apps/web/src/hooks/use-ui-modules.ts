"use client";

import { getUiModules } from "@/lib/api-client/gbx";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const useUiModules = (serverId: string, enabled = true) =>
  useQuery({
    queryKey: queryKeys.uiModules(serverId),
    queryFn: ({ signal }) =>
      unwrap(getUiModules(serverId, signal), "GetUiModulesError"),
    enabled: !!serverId && enabled,
    // Modules change with the mode script and in-game; read fresh when the tab opens
    staleTime: 0,
  });
