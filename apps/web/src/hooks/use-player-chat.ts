"use client";

import { getRecentPlayerChat } from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const usePlayerChat = (
  serverId: string,
  login: string,
  enabled: boolean,
) =>
  useQuery({
    queryKey: queryKeys.playerChat(serverId, login),
    queryFn: ({ signal }) =>
      unwrap(
        getRecentPlayerChat(serverId, login, signal),
        "GetRecentPlayerChatError",
      ),
    enabled: enabled && !!serverId && !!login,
    // Chat moves on, so read it again whenever the dialog opens
    staleTime: 0,
  });
