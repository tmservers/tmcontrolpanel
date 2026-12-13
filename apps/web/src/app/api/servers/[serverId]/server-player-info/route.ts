import { apiRoute } from "@/lib/api-route";
import { getServerPlayerInfo } from "@/services/gbx/advanced";

export const GET = apiRoute<{ serverId: string }>(async ({ params }) => {
  return getServerPlayerInfo(params.serverId);
});
