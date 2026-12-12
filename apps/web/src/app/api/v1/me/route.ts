import { getMeFor } from "@/lib/public-api/account";
import { publicApiRoute } from "@/lib/public-api/route";
import { getMe } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(getMe, async ({ principal }) => ({
  data: await getMeFor(principal),
}));
