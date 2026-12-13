"use client";

import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { getPlayerList } from "@/lib/api-client/gbx";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";
import type { LiveInfo } from "@tmcontrolpanel/shared";
import { useEffect } from "react";

// Player list of a server, refetched whenever the live socket reports a changed players object
export function useLivePlayers(
  serverId: string,
  players: LiveInfo["players"] | undefined,
) {
  const hasPlayers = !!players;
  const query = useQuery({
    queryKey: queryKeys.players(serverId),
    queryFn: () => unwrap(getPlayerList(serverId), "GetPlayerListError"),
    enabled: hasPlayers,
  });
  useQueryErrorToast(query.error, "Error fetching player list");

  const { refetch } = query;
  useEffect(() => {
    if (hasPlayers) refetch();
  }, [players]);

  return query.data ?? [];
}
