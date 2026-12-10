import { apiRoute, parseQuery } from "@/lib/api-route";
import { getControllerTargets } from "@/services/controllers";
import { z } from "zod";

const querySchema = z.object({
  projectId: z.string().min(1).max(128),
  machineId: z.string().min(1).max(128),
});

export const GET = apiRoute<{ serverId: string }>(({ params, query }) => {
  const { projectId, machineId } = parseQuery(query, querySchema);
  return getControllerTargets(params.serverId, projectId, machineId);
});
