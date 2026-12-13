import { apiRoute, parseQuery } from "@/lib/api-route";
import { getControllerTargets } from "@/services/controllers";
import { z } from "zod";

const id = z.string().min(1).max(128);
// Without a cloud machine, the server's own machine is read
const querySchema = z.union([
  z.object({ projectId: id, machineId: id }),
  z.object({
    projectId: z.undefined().optional(),
    machineId: z.undefined().optional(),
  }),
]);

export const GET = apiRoute<{ serverId: string }>(({ params, query }) => {
  const { projectId, machineId } = parseQuery(query, querySchema);
  return getControllerTargets(
    params.serverId,
    projectId && machineId ? { projectId, machineId } : null,
  );
});
