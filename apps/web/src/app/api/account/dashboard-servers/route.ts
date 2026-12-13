import { apiRoute } from "@/lib/api-route";
import { getDashboardServers } from "@/services/database/custom-dashboards";

export const GET = apiRoute(async () => getDashboardServers());
