import { apiRoute } from "@/lib/api-route";
import { getModeScript } from "@/services/gbx/game";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getModeScript(params.serverId),
);
