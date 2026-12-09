import { apiRoute } from "@/lib/api-route";
import { getMatchEventsOverview } from "@/services/cloud/match-events";

export const GET = apiRoute<{ projectId: string }>(({ params }) =>
  getMatchEventsOverview(params.projectId),
);
