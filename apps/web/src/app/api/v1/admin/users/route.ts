import { listPanelUsersAs } from "@/actions/database/server-only/panel-users";
import { requireUserToken } from "@/lib/public-api/groups";
import { publicApiRoute } from "@/lib/public-api/route";
import { listPanelUsers } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listPanelUsers,
  async ({ principal, actor, query }) => {
    requireUserToken(principal);
    const { data, total } = await listPanelUsersAs(actor, query);
    return {
      data,
      pagination: { page: query.page, pageSize: query.pageSize, total },
    };
  },
);
