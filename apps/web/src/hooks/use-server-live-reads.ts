"use client";

import { getMapByUid, getMapList } from "@/lib/api-client/database";
import {
  getChatHistory,
  getCurrentMapIndex,
  getJukebox,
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

export const useJukebox = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.jukebox(serverId),
    queryFn: () => unwrap(getJukebox(serverId), "GetJukeboxError"),
    enabled: !!serverId,
  });

// Same key and freshness as the live map info card, so both share one request
export const useMapByUid = (uid?: string) =>
  useQuery({
    queryKey: queryKeys.map(uid ?? ""),
    queryFn: () => unwrap(getMapByUid(uid!), "GetMapByUidError"),
    enabled: !!uid,
    staleTime: 5 * 60 * 1000,
  });
