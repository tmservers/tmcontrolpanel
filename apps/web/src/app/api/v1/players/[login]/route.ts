import { toApiPlayerProfile } from "@/lib/public-api/dto";
import { publicApiRoute } from "@/lib/public-api/route";
import {
  getPlayerProfileAs,
  getPlayerRecentMatchesAs,
} from "@/services/database/player-profiles";
import { getPlayerProfile } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  getPlayerProfile,
  async ({ actor, params }) => {
    const [profile, matches] = await Promise.all([
      getPlayerProfileAs(actor, params.login),
      getPlayerRecentMatchesAs(actor, params.login),
    ]);
    return {
      data: toApiPlayerProfile(
        profile,
        matches.map((m) => ({
          id: m.id,
          serverId: m.serverId,
          mode: m.mode,
          map: m.map,
          createdAt: m.createdAt.toISOString(),
        })),
      ),
    };
  },
);
