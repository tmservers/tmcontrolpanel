import { apiRoute, parse, parseQuery } from "@/lib/api-route";
import { getCloudStackLogs } from "@/services/cloud/stacks";
import { z } from "zod";

const logTarget = z.enum(["dedicated", "filemanager", "servercontroller"]);

export const GET = apiRoute<{
  projectId: string;
  serverId: string;
  serverNumber: string;
}>(({ params, query }) => {
  const p = parse(
    z.object({
      projectId: z.string(),
      serverId: z.string().max(128),
      serverNumber: z.string(),
    }),
    params,
  );
  const q = parseQuery(
    query,
    z.object({ target: logTarget.default("dedicated") }),
  );
  const serverNumber = parse(z.number(), Number(p.serverNumber));
  return getCloudStackLogs(p.projectId, p.serverId, serverNumber, q.target);
});
