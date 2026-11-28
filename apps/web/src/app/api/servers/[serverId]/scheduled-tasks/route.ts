import { apiRoute } from "@/lib/api-route";
import { getScheduledTasks } from "@/services/database/scheduled-tasks";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getScheduledTasks(params.serverId),
);
