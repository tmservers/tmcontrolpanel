import { apiRoute } from "@/lib/api-route";
import { getServerSnapshots } from "@/services/database/snapshots";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getServerSnapshots(params.serverId),
);
