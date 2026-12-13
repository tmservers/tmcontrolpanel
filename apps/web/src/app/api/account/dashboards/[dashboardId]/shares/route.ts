import { apiRoute, parse } from "@/lib/api-route";
import { dashboardIdSchema } from "@/lib/custom-dashboards";
import { getDashboardShares } from "@/services/database/custom-dashboards";

export const GET = apiRoute<{ dashboardId: string }>(async ({ params }) =>
  getDashboardShares(parse(dashboardIdSchema, params.dashboardId)),
);
