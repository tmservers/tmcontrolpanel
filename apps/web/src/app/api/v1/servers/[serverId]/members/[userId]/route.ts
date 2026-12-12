import {
  removeServerMemberAs,
  updateServerMemberAs,
} from "@/actions/database/server-only/group-admin";
import { requireUserToken } from "@/lib/public-api/groups";
import { publicApiRoute } from "@/lib/public-api/route";
import {
  removeServerMember,
  updateServerMember,
} from "@tmcontrolpanel/shared/public-api";

export const PATCH = publicApiRoute(
  updateServerMember,
  async ({ principal, actor, params, body }) => {
    requireUserToken(principal);
    return {
      data: await updateServerMemberAs(
        actor,
        params.serverId,
        params.userId,
        body.role,
      ),
    };
  },
);

export const DELETE = publicApiRoute(
  removeServerMember,
  async ({ principal, actor, params }) => {
    requireUserToken(principal);
    await removeServerMemberAs(actor, params.serverId, params.userId);
  },
);
