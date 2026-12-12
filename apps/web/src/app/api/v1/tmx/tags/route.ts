import { publicApiRoute } from "@/lib/public-api/route";
import { listTmxTags as listTags } from "@/lib/public-api/tmx";
import { listTmxTags } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(listTmxTags, async () => ({
  data: await listTags(),
}));
