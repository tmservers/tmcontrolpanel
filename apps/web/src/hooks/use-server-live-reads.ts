"use client";

import { getMapList } from "@/lib/api-client/database";
import {
  getChatHistory,
  getCurrentMapIndex,
  getServerPlayerInfo,
} from "@/lib/api-client/gbx";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const useChatHistory = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.chatHistory(serverId),
    queryFn: ({ signal }) =>
      unwrap(getChatHistory(serverId, signal), "GetChatHistoryError"),
    // Refetch on mount: the live chat buffer starts empty each time the page opens
    staleTime: 0,
  });

export const useServerPlayerInfo = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.serverPlayerInfo(serverId),
    queryFn: ({ signal }) =>
      unwrap(getServerPlayerInfo(serverId, signal), "GetServerPlayerInfoError"),
    staleTime: Infinity,
  });

export const useCurrentMapIndex = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.currentMapIndex(serverId),
    queryFn: ({ signal }) =>
      unwrap(getCurrentMapIndex(serverId, signal), "GetCurrentMapIndexError"),
    staleTime: 0,
  });

export const useMapList = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.mapList(serverId),
    queryFn: ({ signal }) =>
      unwrap(getMapList(serverId, undefined, 0), "GetMapListError"),
    enabled: !!serverId,
  });
