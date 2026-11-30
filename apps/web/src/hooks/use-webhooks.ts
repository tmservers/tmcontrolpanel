"use client";

import {
  getGroupWebhooks,
  getServerWebhooks,
  getWebhookDeliveries,
} from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const useServerWebhooks = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.serverWebhooks(serverId),
    queryFn: ({ signal }) =>
      unwrap(getServerWebhooks(serverId, signal), "GetServerWebhooksError"),
    enabled: !!serverId,
  });

export const useGroupWebhooks = (groupId: string) =>
  useQuery({
    queryKey: queryKeys.groupWebhooks(groupId),
    queryFn: ({ signal }) =>
      unwrap(getGroupWebhooks(groupId, signal), "GetGroupWebhooksError"),
    enabled: !!groupId,
  });

export const useWebhookDeliveries = (webhookId: string) =>
  useQuery({
    queryKey: queryKeys.webhookDeliveries(webhookId),
    queryFn: ({ signal }) =>
      unwrap(
        getWebhookDeliveries(webhookId, signal),
        "GetWebhookDeliveriesError",
      ),
    enabled: !!webhookId,
    // The log changes in the background, so every opening reads it again
    refetchOnMount: "always",
  });
