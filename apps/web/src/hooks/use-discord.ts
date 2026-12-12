"use client";

import {
  getDiscordStatus,
  getGroupDiscord,
  getServerDiscord,
} from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

// False while loading or when DISCORD_BOT_URL is empty, so Discord UI stays hidden
export const useDiscordEnabled = () => {
  const query = useQuery({
    queryKey: queryKeys.discordStatus(),
    queryFn: ({ signal }) =>
      unwrap(getDiscordStatus(signal), "GetDiscordStatusError"),
    staleTime: Infinity,
  });
  return query.data?.enabled === true;
};

export const useServerDiscord = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.serverDiscord(serverId),
    queryFn: ({ signal }) =>
      unwrap(getServerDiscord(serverId, signal), "GetServerDiscordError"),
    enabled: !!serverId,
  });

export const useGroupDiscord = (groupId: string) =>
  useQuery({
    queryKey: queryKeys.groupDiscord(groupId),
    queryFn: ({ signal }) =>
      unwrap(getGroupDiscord(groupId, signal), "GetGroupDiscordError"),
    enabled: !!groupId,
  });
