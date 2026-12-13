"use client";

import {
  getCustomDashboard,
  getCustomDashboards,
  getDashboardServers,
  getDashboardShares,
  getShareCandidates,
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

// Owner only; the share dialog loads it when it opens
export const useDashboardShares = (id: string, enabled = true) =>
  useQuery({
    queryKey: queryKeys.dashboardShares(id),
    queryFn: ({ signal }) =>
      unwrap(getDashboardShares(id, signal), "GetDashboardSharesError"),
    enabled,
  });

export const useShareCandidates = (enabled = true) =>
  useQuery({
    queryKey: queryKeys.dashboardShareCandidates(),
    queryFn: ({ signal }) =>
      unwrap(getShareCandidates(signal), "GetShareCandidatesError"),
    enabled,
  });
