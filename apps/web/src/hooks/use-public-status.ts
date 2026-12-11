"use client";

import { getPublicStatus } from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";
import type { PublicStatus } from "@tmcontrolpanel/shared";

// Polls because anonymous visitors can't get a WebSocket ticket; the route caches for 10s
export const usePublicStatus = (slug: string, initialData?: PublicStatus) =>
  useQuery({
    queryKey: queryKeys.publicStatus(slug),
    queryFn: ({ signal }) =>
      unwrap(getPublicStatus(slug, signal), "GetPublicStatusError"),
    initialData,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
    staleTime: 10_000,
  });
