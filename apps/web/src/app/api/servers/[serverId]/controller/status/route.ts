import { apiRoute } from "@/lib/api-route";
import { getServerControllerStatus } from "@/services/controllers";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getServerControllerStatus(params.serverId),
);
