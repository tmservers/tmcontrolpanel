import { apiRoute } from "@/lib/api-route";
import { getCurrentMapIndex } from "@/services/gbx/map";

export const GET = apiRoute<{ serverId: string }>(async ({ params }) => {
  return getCurrentMapIndex(params.serverId);
});
