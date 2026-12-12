import { toApiPlayerSearchResult } from "@/lib/public-api/dto";
import { publicApiRoute } from "@/lib/public-api/route";
import { searchPlayersAs } from "@/services/database/player-profiles";
import { searchPlayers } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(searchPlayers, async ({ actor, query }) => {
  const players = await searchPlayersAs(actor, query.query ?? "", query.limit);
  return { data: players.map(toApiPlayerSearchResult) };
});
