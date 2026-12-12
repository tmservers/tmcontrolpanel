import { listMachines } from "@/lib/public-api/cloud";
import { publicApiRoute } from "@/lib/public-api/route";
import { listCloudMachines } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listCloudMachines,
  async ({ principal, params }) => listMachines(principal, params.projectId),
);
