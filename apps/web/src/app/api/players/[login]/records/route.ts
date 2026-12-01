import { paginatedRoute } from "@/lib/api-route";
import { getPlayerRecordsPaginated } from "@/services/database/player-profiles";

export const GET = paginatedRoute<{ login: string }, string>(
  getPlayerRecordsPaginated,
  (params) => params.login,
);
