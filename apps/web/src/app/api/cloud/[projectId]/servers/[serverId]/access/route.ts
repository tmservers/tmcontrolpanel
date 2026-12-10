import { apiRoute, parse } from "@/lib/api-route";
import { getCustomMachineAccess } from "@/services/cloud/servers";
import { z } from "zod";

export const GET = apiRoute<{ projectId: string; serverId: string }>(
  ({ params }) => {
    const p = parse(
      z.object({ projectId: z.string(), serverId: z.string().max(128) }),
      params,
    );
    return getCustomMachineAccess(p.projectId, p.serverId);
  },
);
