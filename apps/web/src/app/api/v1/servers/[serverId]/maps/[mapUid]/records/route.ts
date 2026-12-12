import { publicApiRoute } from "@/lib/public-api/route";
import { getMapLeaderboardAs } from "@/services/database/records";
import { getMapLeaderboard } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  getMapLeaderboard,
  async ({ actor, params, query }) => {
    const { entries, total } = await getMapLeaderboardAs(
      actor,
      params.serverId,
      params.mapUid,
      query.page,
      query.pageSize,
    );
    return {
      data: entries.map((e) => ({
        ...e,
        achievedAt: e.achievedAt.toISOString(),
      })),
      pagination: { page: query.page, pageSize: query.pageSize, total },
    };
  },
);
