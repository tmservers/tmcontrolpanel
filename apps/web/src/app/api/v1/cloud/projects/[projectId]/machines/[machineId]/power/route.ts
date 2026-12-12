import { powerMachine } from "@/lib/public-api/cloud";
import { publicApiRoute } from "@/lib/public-api/route";
import { powerCloudMachine } from "@tmcontrolpanel/shared/public-api";

export const POST = publicApiRoute(
  powerCloudMachine,
  async ({ principal, params, body }) =>
    powerMachine(principal, params.projectId, params.machineId, body),
);
