import { apiRoute, parse } from "@/lib/api-route";
import { dashboardIdSchema } from "@/lib/custom-dashboards";
import { getCustomDashboard } from "@/services/database/custom-dashboards";

export const GET = apiRoute<{ dashboardId: string }>(async ({ params }) =>
  getCustomDashboard(parse(dashboardIdSchema, params.dashboardId)),
);
