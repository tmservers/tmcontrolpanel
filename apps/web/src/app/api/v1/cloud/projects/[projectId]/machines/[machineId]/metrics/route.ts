import { getMachineMetrics } from "@/lib/public-api/cloud";
import { publicApiRoute } from "@/lib/public-api/route";
import { getCloudMachineMetrics } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  getCloudMachineMetrics,
  async ({ principal, params, query }) =>
    getMachineMetrics(principal, params.projectId, params.machineId, query),
);
