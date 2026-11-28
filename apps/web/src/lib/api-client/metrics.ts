import type { getMetricsSummary } from "@/services/metrics";
import { apiGet } from "./http";
export const getAdminMetrics = (
  signal?: AbortSignal,
): ReturnType<typeof getMetricsSummary> =>
  apiGet("/api/admin/metrics", undefined, { signal });
