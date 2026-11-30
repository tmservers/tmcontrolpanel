"use client";

import { getScheduledTasks } from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const useScheduledTasks = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.scheduledTasks(serverId),
    queryFn: ({ signal }) =>
      unwrap(getScheduledTasks(serverId, signal), "GetScheduledTasksError"),
    enabled: !!serverId,
    // Runs happen in the GBX service, so poll to pick up their results
    refetchInterval: 15_000,
  });
