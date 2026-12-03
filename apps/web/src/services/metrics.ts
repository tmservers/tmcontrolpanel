import { doServerActionWithAuth } from "@/lib/actions";
import { gbxService } from "@/lib/gbx-service";
import { summarizeMetrics } from "@/lib/metrics-summary";
import { routePermissions } from "@/routes";
import "server-only";

// Metrics of every GBX node, summarized for the admin metrics page
export async function getMetricsSummary() {
  return doServerActionWithAuth(routePermissions.admin.metrics.view, async () =>
    summarizeMetrics(await gbxService.metrics()),
  );
}
