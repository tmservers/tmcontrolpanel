import { apiRoute, parse } from "@/lib/api-route";
import { getCloudPowerSchedule } from "@/services/cloud/power";
import { z } from "zod";

export const GET = apiRoute<{ projectId: string; serverId: string }>(
  ({ params }) => {
    const p = parse(
      z.object({ projectId: z.string(), serverId: z.string().max(128) }),
      params,
    );
    return getCloudPowerSchedule(p.projectId, p.serverId);
  },
);
