import { publicApiRoute } from "@/lib/public-api/route";
import { getServerSnapshotDiffAs } from "@/services/database/snapshots";
import { compareSnapshots } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  compareSnapshots,
  async ({ actor, params, query }) => ({
    data: await getServerSnapshotDiffAs(
      actor,
      params.serverId,
      query.from,
      query.to,
    ),
  }),
);
