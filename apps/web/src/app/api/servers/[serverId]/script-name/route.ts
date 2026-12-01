import { apiRoute } from "@/lib/api-route";
import { getScriptName } from "@/services/gbx/game";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getScriptName(params.serverId),
);
