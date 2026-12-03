import { apiRoute } from "@/lib/api-route";
import { getServerSnapshot } from "@/services/database/snapshots";

export const GET = apiRoute<{ serverId: string; snapshotId: string }>(
  ({ params }) => getServerSnapshot(params.serverId, params.snapshotId),
);
