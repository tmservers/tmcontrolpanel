import { apiRoute, parse } from "@/lib/api-route";
import { getCloudLocations } from "@/services/cloud/servers";
import { z } from "zod";

export const GET = apiRoute<{ projectId: string }>(({ params }) => {
  const { projectId } = parse(z.object({ projectId: z.string() }), params);
  return getCloudLocations(projectId);
});
