import { apiRoute, parseQuery } from "@/lib/api-route";
import { getServerControllerLogs } from "@/services/controllers";
import { z } from "zod";

const querySchema = z.object({
  lines: z.coerce.number().int().min(1).max(5000).default(500),
});

export const GET = apiRoute<{ serverId: string }>(({ params, query }) => {
  const { lines } = parseQuery(query, querySchema);
  return getServerControllerLogs(params.serverId, lines);
});
