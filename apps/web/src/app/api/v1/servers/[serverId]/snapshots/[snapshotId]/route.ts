import { toApiSnapshotSummary } from "@/lib/public-api/dto";
import { publicApiRoute } from "@/lib/public-api/route";
import { getServerSnapshotAs } from "@/services/database/snapshots";
import { getSnapshot } from "@tmcontrolpanel/shared/public-api";

// The service redacts secrets before the contract sees the data
export const GET = publicApiRoute(getSnapshot, async ({ actor, params }) => {
  const snapshot = await getServerSnapshotAs(
    actor,
    params.serverId,
    params.snapshotId,
  );
  return { data: { ...toApiSnapshotSummary(snapshot), data: snapshot.data } };
});
