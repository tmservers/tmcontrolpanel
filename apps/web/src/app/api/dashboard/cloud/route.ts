import { apiRoute } from "@/lib/api-route";
import { getDashboardCloudProjects } from "@/services/dashboard";

export const GET = apiRoute(() => {
  return getDashboardCloudProjects();
});
