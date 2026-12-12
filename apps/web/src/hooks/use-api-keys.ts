"use client";

import {
  getApiTokenTargets,
  getGroupApiKeys,
  getMyApiTokens,
  getOAuthGrants,
  getServerApiKeys,
} from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const useServerApiKeys = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.serverApiKeys(serverId),
    queryFn: ({ signal }) =>
      unwrap(getServerApiKeys(serverId, signal), "GetServerApiKeysError"),
    enabled: !!serverId,
  });

export const useGroupApiKeys = (groupId: string) =>
  useQuery({
    queryKey: queryKeys.groupApiKeys(groupId),
    queryFn: ({ signal }) =>
      unwrap(getGroupApiKeys(groupId, signal), "GetGroupApiKeysError"),
    enabled: !!groupId,
  });

export const useMyApiTokens = () =>
  useQuery({
    queryKey: queryKeys.myApiTokens(),
    queryFn: ({ signal }) =>
      unwrap(getMyApiTokens(signal), "GetMyApiTokensError"),
  });

// Only needed while the create form is open
export const useApiTokenTargets = (enabled: boolean) =>
  useQuery({
    queryKey: queryKeys.apiTokenTargets(),
    queryFn: ({ signal }) =>
      unwrap(getApiTokenTargets(signal), "GetApiTokenTargetsError"),
    enabled,
    staleTime: 60_000,
  });

export const useOAuthGrants = (all: boolean) =>
  useQuery({
    queryKey: queryKeys.oauthGrants(all),
    queryFn: ({ signal }) =>
      unwrap(getOAuthGrants(all, signal), "GetOAuthGrantsError"),
  });
