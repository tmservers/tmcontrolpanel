import { listProjects } from "@/lib/public-api/cloud";
import { publicApiRoute } from "@/lib/public-api/route";
import { listCloudProjects } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listCloudProjects,
  async ({ principal, query }) => listProjects(principal, query),
);
