import { updateControllerAs } from "@/actions/cloud/server-only/controller-api";
import { publicApiRoute, takeBucket } from "@/lib/public-api/route";
import { updateController } from "@tmcontrolpanel/shared/public-api";

export const POST = publicApiRoute(
  updateController,
  async ({ actor, params, principal }) => {
    await takeBucket(`api-controller:${principal.keyId}`, 10, 5);
    return { data: await updateControllerAs(actor, params.serverId) };
  },
);
