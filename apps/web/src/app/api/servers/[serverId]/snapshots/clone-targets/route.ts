import { apiRoute } from "@/lib/api-route";
import { getSnapshotCloneTargets } from "@/services/database/snapshots";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getSnapshotCloneTargets(params.serverId),
);
