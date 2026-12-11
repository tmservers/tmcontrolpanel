import { apiRoute } from "@/lib/api-route";
import { getPauseState } from "@/services/gbx/game";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getPauseState(params.serverId),
);
