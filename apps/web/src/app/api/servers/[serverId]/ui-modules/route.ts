import { apiRoute } from "@/lib/api-route";
import { getUiModules } from "@/services/gbx/ui-modules";

export const GET = apiRoute<{ serverId: string }>(async ({ params }) => {
  return getUiModules(params.serverId);
});
