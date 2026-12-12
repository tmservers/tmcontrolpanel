import { getControllerAs } from "@/actions/cloud/server-only/controller-api";
import { toApiController } from "@/lib/public-api/dto";
import { publicApiRoute } from "@/lib/public-api/route";
import { getController } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(getController, async ({ actor, params }) => ({
  data: toApiController(await getControllerAs(actor, params.serverId)),
}));
