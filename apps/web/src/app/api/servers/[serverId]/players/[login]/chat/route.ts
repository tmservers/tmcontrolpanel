import { apiRoute } from "@/lib/api-route";
import { getRecentPlayerChat } from "@/services/database/chat-messages";

export const GET = apiRoute<{ serverId: string; login: string }>(({ params }) =>
  getRecentPlayerChat(params.serverId, params.login),
);
