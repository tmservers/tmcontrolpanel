import { ApiValidationError, apiRoute } from "@/lib/api-route";
import { getServerSnapshotDiff } from "@/services/database/snapshots";

export const GET = apiRoute<{ serverId: string }>(({ params, query }) => {
  const from = query.get("from");
  const to = query.get("to");
  if (!from || !to) throw new ApiValidationError("from and to are required");
  return getServerSnapshotDiff(params.serverId, from, to);
});
