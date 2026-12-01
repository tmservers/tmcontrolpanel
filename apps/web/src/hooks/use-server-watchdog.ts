"use client";

import { getServerWatchdog } from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const useServerWatchdog = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.serverWatchdog(serverId),
    queryFn: ({ signal }) =>
      unwrap(getServerWatchdog(serverId, signal), "GetServerWatchdogError"),
    enabled: !!serverId,
    // The form takes its defaults from this read, so it must not start from a cached copy
    refetchOnMount: "always",
  });
