"use client";

import {
  getCustomDashboard,
  getCustomDashboards,
  getDashboardServers,
} from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const useCustomDashboards = () =>
  useQuery({
    queryKey: queryKeys.customDashboards(),
    queryFn: ({ signal }) =>
      unwrap(getCustomDashboards(signal), "GetCustomDashboardsError"),
  });

export const useCustomDashboard = (id: string) =>
  useQuery({
    queryKey: queryKeys.customDashboard(id),
    queryFn: ({ signal }) =>
      unwrap(getCustomDashboard(id, signal), "GetCustomDashboardError"),
    // The editor owns the layout once loaded; refetching would drop unsaved moves
    staleTime: Infinity,
  });

export const useDashboardServers = () =>
  useQuery({
    queryKey: queryKeys.dashboardServers(),
    queryFn: ({ signal }) =>
      unwrap(getDashboardServers(signal), "GetDashboardServersError"),
  });
