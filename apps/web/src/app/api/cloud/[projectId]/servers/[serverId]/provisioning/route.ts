import { apiRoute, parse, parseQuery } from "@/lib/api-route";
import { getCloudProvisioning } from "@/services/cloud/stacks";
import { z } from "zod";

export const GET = apiRoute<{ projectId: string; serverId: string }>(
  ({ params, query }) => {
    const p = parse(
      z.object({ projectId: z.string(), serverId: z.string().max(128) }),
      params,
    );
    const q = parseQuery(
      query,
      z.object({ panelServerId: z.string().optional() }),
    );
    return getCloudProvisioning(
      p.projectId,
      p.serverId,
      q.panelServerId || undefined,
    );
  },
);
