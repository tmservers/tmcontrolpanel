import { paginatedRoute } from "@/lib/api-route";
import { getPlayerChatPaginated } from "@/services/database/player-profiles";

export const GET = paginatedRoute<{ login: string }, string>(
  getPlayerChatPaginated,
  (params) => params.login,
);
