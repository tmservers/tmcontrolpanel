import { apiRoute } from "@/lib/api-route";
import { getServerControllerSettings } from "@/services/controllers";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getServerControllerSettings(params.serverId),
);
