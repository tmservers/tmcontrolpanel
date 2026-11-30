"use client";

import { getPlayerProfile } from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const usePlayerProfile = (login: string) =>
  useQuery({
    queryKey: queryKeys.playerProfile(login),
    queryFn: ({ signal }) =>
      unwrap(getPlayerProfile(login, signal), "GetPlayerProfileError"),
    enabled: !!login,
    staleTime: 30_000,
  });
