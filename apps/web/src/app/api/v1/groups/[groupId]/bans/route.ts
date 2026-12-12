import { addGroupBanAs } from "@/actions/database/server-only/group-bans";
import { requireGroupAccess } from "@/lib/public-api/groups";
import { publicApiRoute } from "@/lib/public-api/route";
import { listGroupBansAs, toApiGroupBan } from "@/services/database/group-bans";
import { addGroupBan, listGroupBans } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listGroupBans,
  async ({ principal, actor, params, query }) => {
    requireGroupAccess(principal, params.groupId);
    const { data, total } = await listGroupBansAs(actor, params.groupId, query);
    return {
      data,
      pagination: { page: query.page, pageSize: query.pageSize, total },
    };
  },
);

export const POST = publicApiRoute(
  addGroupBan,
  async ({ principal, actor, params, body }) => {
    requireGroupAccess(principal, params.groupId);
    return {
      data: toApiGroupBan(
        await addGroupBanAs(actor, params.groupId, {
          ...body,
          expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        }),
      ),
    };
  },
);
