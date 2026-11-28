"use client";

import { getAdminMetrics } from "@/lib/api-client/metrics";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const useAdminMetrics = () =>
  useQuery({
    queryKey: queryKeys.adminMetrics,
    queryFn: ({ signal }) =>
      unwrap(getAdminMetrics(signal), "GetAdminMetricsError"),
    refetchInterval: 10_000,
  });
