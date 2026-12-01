"use client";

import { getModeScript } from "@/lib/api-client/gbx";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import type { ModeScript } from "@/services/gbx/game";
import { useQuery } from "@tanstack/react-query";

// Starts from the server-rendered read; refreshed by invalidating the key when a map starts
export const useModeScript = (serverId: string, initialData: ModeScript) =>
  useQuery({
    queryKey: queryKeys.modeScript(serverId),
    queryFn: ({ signal }) =>
      unwrap(getModeScript(serverId, signal), "GetModeScriptError"),
    initialData,
    staleTime: Infinity,
    // Dropped on leaving the page, so the next visit starts from the fresh server read
    gcTime: 0,
  });
