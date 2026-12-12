import { apiRoute } from "@/lib/api-route";
import { getServerDiscord } from "@/services/database/discord-integration";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getServerDiscord(params.serverId),
);
