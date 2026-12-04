import { apiRoute } from "@/lib/api-route";
import { getMatchSettings } from "@/services/filemanager";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getMatchSettings(params.serverId),
);
