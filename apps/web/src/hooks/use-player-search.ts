"use client";

import { searchPlayers } from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

export const usePlayerSearch = (query: string) =>
  useQuery({
    queryKey: queryKeys.playerSearch(query),
    queryFn: ({ signal }) =>
      unwrap(searchPlayers(query, signal), "SearchPlayersError"),
    // The service ignores single characters
    enabled: query.length !== 1,
    // Keeps the old results on screen while typing
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
