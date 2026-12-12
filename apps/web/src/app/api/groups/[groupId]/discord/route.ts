import { apiRoute } from "@/lib/api-route";
import { getGroupDiscord } from "@/services/database/discord-integration";

export const GET = apiRoute<{ groupId: string }>(({ params }) =>
  getGroupDiscord(params.groupId),
);
