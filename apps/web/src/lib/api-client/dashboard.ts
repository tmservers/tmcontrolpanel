import type * as Dashboard from "@/services/dashboard";
import { apiGet } from "./http";

export const getDashboardCloudProjects = (
  signal?: AbortSignal,
): ReturnType<typeof Dashboard.getDashboardCloudProjects> =>
  apiGet("/api/dashboard/cloud", undefined, { signal });

export const getDashboardActivity = (
  signal?: AbortSignal,
): ReturnType<typeof Dashboard.getDashboardActivity> =>
  apiGet("/api/dashboard/activity", undefined, { signal });

export const getDashboardAdminStats = (
  signal?: AbortSignal,
): ReturnType<typeof Dashboard.getDashboardAdminStats> =>
  apiGet("/api/dashboard/admin", undefined, { signal, dates: true });
