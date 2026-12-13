import { apiRoute } from "@/lib/api-route";
import { getCustomDashboards } from "@/services/database/custom-dashboards";

export const GET = apiRoute(async () => getCustomDashboards());
