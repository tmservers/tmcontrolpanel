import { apiRoute } from "@/lib/api-route";
import { getPlayerProfile } from "@/services/database/player-profiles";

export const GET = apiRoute<{ login: string }>(({ params }) =>
  getPlayerProfile(params.login),
);
