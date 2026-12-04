"use client";

import { getServerStatusPage } from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const useServerStatusPage = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.serverStatusPage(serverId),
    queryFn: ({ signal }) =>
      unwrap(getServerStatusPage(serverId, signal), "GetServerStatusPageError"),
    enabled: !!serverId,
    // The form takes its defaults from this read, so it must not start from a cached copy
    refetchOnMount: "always",
  });
