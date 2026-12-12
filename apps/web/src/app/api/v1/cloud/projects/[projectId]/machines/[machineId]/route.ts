import { getMachine } from "@/lib/public-api/cloud";
import { publicApiRoute } from "@/lib/public-api/route";
import { getCloudMachine } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  getCloudMachine,
  async ({ principal, params }) =>
    getMachine(principal, params.projectId, params.machineId),
);
