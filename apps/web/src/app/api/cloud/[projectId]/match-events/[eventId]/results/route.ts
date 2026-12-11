import { apiRoute } from "@/lib/api-route";
import { getMatchEventResults } from "@/services/cloud/match-events";

export const GET = apiRoute<{ projectId: string; eventId: string }>(
  ({ params }) => getMatchEventResults(params.projectId, params.eventId),
);
