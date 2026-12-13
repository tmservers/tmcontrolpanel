import { apiRoute } from "@/lib/api-route";
import { getChatHistory } from "@/services/gbx/advanced";

export const GET = apiRoute<{ serverId: string }>(async ({ params }) => {
  return getChatHistory(params.serverId);
});
