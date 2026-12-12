import { toApiMatchDetail } from "@/lib/public-api/dto";
import { notFound, publicApiRoute } from "@/lib/public-api/route";
import { getLatestMatchAs } from "@/services/database/matches";
import { getLatestMatch } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(getLatestMatch, async ({ actor, params }) => {
  const match = await getLatestMatchAs(actor, params.serverId);
  if (!match) throw notFound("No recorded matches");
  return { data: toApiMatchDetail(match) };
});
