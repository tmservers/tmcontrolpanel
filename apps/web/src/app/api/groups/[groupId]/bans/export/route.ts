import { apiRoute } from "@/lib/api-route";
import { exportGroupBans } from "@/services/database/group-bans";

export const GET = apiRoute<{ groupId: string }>(({ params }) =>
  exportGroupBans(params.groupId),
);
