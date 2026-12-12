import { addServerMemberAs } from "@/actions/database/server-only/group-admin";
import { requireUserToken } from "@/lib/public-api/groups";
import { publicApiRoute } from "@/lib/public-api/route";
import { getServerMembersAs } from "@/services/database/group-members";
import {
  addServerMember,
  listServerMembers,
} from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listServerMembers,
  async ({ principal, actor, params }) => {
    requireUserToken(principal);
    return { data: await getServerMembersAs(actor, params.serverId) };
  },
);

export const POST = publicApiRoute(
  addServerMember,
  async ({ principal, actor, params, body }) => {
    requireUserToken(principal);
    const { role, ...target } = body;
    return {
      data: await addServerMemberAs(actor, params.serverId, target, role),
    };
  },
);
