import { apiRoute, parse, parseQuery } from "@/lib/api-route";
import { getCloudServerMetrics } from "@/services/cloud/servers";
import { z } from "zod";

export const GET = apiRoute<{ projectId: string; serverId: string }>(
  ({ params, query }) => {
    const p = parse(
      z.object({ projectId: z.string(), serverId: z.string().max(128) }),
      params,
    );
    const q = parseQuery(
      query,
      z.object({ start: z.coerce.date(), end: z.coerce.date().optional() }),
    );
    return getCloudServerMetrics(p.projectId, p.serverId, q.start, q.end);
  },
);
