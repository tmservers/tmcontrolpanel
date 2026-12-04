import { apiRoute } from "@/lib/api-route";
import { getPalettePlugins } from "@/services/plugins";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getPalettePlugins(params.serverId),
);
