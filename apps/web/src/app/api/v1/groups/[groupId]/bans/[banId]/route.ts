import { removeGroupBanAs } from "@/actions/database/server-only/group-bans";
import { requireGroupAccess } from "@/lib/public-api/groups";
import { publicApiRoute } from "@/lib/public-api/route";
import { removeGroupBan } from "@tmcontrolpanel/shared/public-api";

export const DELETE = publicApiRoute(
  removeGroupBan,
  async ({ principal, actor, params }) => {
    requireGroupAccess(principal, params.groupId);
    await removeGroupBanAs(actor, params.groupId, params.banId);
  },
);
