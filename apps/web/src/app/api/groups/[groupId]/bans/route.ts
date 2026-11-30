import { paginatedRoute } from "@/lib/api-route";
import { getGroupBansPaginated } from "@/services/database/group-bans";

export const GET = paginatedRoute<{ groupId: string }, string>(
  (pagination, sorting, filter, groupId = "") =>
    getGroupBansPaginated(pagination, sorting, filter, groupId),
  (params) => params.groupId,
);
