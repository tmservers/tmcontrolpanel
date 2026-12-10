import { apiRoute, parse } from "@/lib/api-route";
import { getCloudStacks } from "@/services/cloud/stacks";
import { z } from "zod";

export const GET = apiRoute<{ projectId: string; serverId: string }>(
  ({ params }) => {
    const p = parse(
      z.object({ projectId: z.string(), serverId: z.string().max(128) }),
      params,
    );
    return getCloudStacks(p.projectId, p.serverId);
  },
);
