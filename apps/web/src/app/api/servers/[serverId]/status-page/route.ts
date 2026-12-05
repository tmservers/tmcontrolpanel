import { apiRoute } from "@/lib/api-route";
import { getServerStatusPage } from "@/services/public-status";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getServerStatusPage(params.serverId),
);
