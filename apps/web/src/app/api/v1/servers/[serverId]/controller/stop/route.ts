import { controllerPowerAs } from "@/actions/cloud/server-only/controller-api";
import { publicApiRoute, takeBucket } from "@/lib/public-api/route";
import { stopController } from "@tmcontrolpanel/shared/public-api";

export const POST = publicApiRoute(
  stopController,
  async ({ actor, params, principal }) => {
    await takeBucket(`api-controller:${principal.keyId}`, 10, 5);
    return { data: await controllerPowerAs(actor, params.serverId, "stop") };
  },
);
