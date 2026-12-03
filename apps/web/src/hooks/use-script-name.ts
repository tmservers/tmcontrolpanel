"use client";

import { getScriptName } from "@/lib/api-client/gbx";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

// Script the server loads next; starts from the server-rendered value, refreshed when a map starts
export const useScriptName = (serverId: string, initialData: string) =>
  useQuery({
    queryKey: queryKeys.scriptName(serverId),
    queryFn: async ({ signal }) =>
      (await unwrap(getScriptName(serverId, signal), "GetScriptNameError"))
        .NextValue,
    initialData,
  });
