import { apiRoute } from "@/lib/api-route";
import { getServerControllerPlugins } from "@/services/controllers";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getServerControllerPlugins(params.serverId),
);
