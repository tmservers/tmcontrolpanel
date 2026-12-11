import { restoreSnapshotAs } from "@/actions/database/server-only/snapshots";
import { publicApiRoute } from "@/lib/public-api/route";
import { restoreSnapshot } from "@tmcontrolpanel/shared/public-api";

export const POST = publicApiRoute(
  restoreSnapshot,
  async ({ actor, params, body }) => ({
    data: await restoreSnapshotAs(actor, params.serverId, params.snapshotId, [
      ...new Set(body.sections),
    ]),
  }),
);
