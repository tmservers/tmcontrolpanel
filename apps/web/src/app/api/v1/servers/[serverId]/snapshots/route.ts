import { createSnapshotAs } from "@/actions/database/server-only/snapshots";
import { toApiSnapshotSummary } from "@/lib/public-api/dto";
import { publicApiRoute } from "@/lib/public-api/route";
import { getServerSnapshotsAs } from "@/services/database/snapshots";
import {
  createSnapshot,
  listSnapshots,
} from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(listSnapshots, async ({ actor, params }) => {
  const snapshots = await getServerSnapshotsAs(actor, params.serverId);
  return { data: snapshots.map(toApiSnapshotSummary) };
});

export const POST = publicApiRoute(
  createSnapshot,
  async ({ actor, params, body }) => {
    const { id } = await createSnapshotAs(actor, params.serverId, body.name);
    return { data: { id, name: body.name } };
  },
);
