import { listServersFor } from "@/lib/public-api/account";
import { publicApiRoute } from "@/lib/public-api/route";
import { listServers } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listServers,
  async ({ principal, query }) => ({
    data: await listServersFor(principal, query),
  }),
);
