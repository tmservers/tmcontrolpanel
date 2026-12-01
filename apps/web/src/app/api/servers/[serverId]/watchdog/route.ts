import { apiRoute } from "@/lib/api-route";
import { getServerWatchdog } from "@/services/database/watchdog";

export const GET = apiRoute<{ serverId: string }>(({ params }) =>
  getServerWatchdog(params.serverId),
);
