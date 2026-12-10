import { apiRoute } from "@/lib/api-route";
import { getServerController } from "@/services/controllers";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getServerController(params.serverId),
);
