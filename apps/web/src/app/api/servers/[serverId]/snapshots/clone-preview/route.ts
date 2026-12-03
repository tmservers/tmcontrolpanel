import { ApiValidationError, apiRoute } from "@/lib/api-route";
import { getSnapshotClonePreview } from "@/services/database/snapshots";

export const GET = apiRoute<{ serverId: string }>(({ params, query }) => {
  const snapshot = query.get("snapshot");
  const target = query.get("target");
  if (!snapshot || !target)
    throw new ApiValidationError("snapshot and target are required");
  return getSnapshotClonePreview(params.serverId, snapshot, target);
});
