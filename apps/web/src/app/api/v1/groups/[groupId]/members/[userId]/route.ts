import {
  removeGroupMemberAs,
  updateGroupMemberAs,
} from "@/actions/database/server-only/group-admin";
import { requireGroupAccess } from "@/lib/public-api/groups";
import { publicApiRoute } from "@/lib/public-api/route";
import {
  removeGroupMember,
  updateGroupMember,
} from "@tmcontrolpanel/shared/public-api";

export const PATCH = publicApiRoute(
  updateGroupMember,
  async ({ principal, actor, params, body }) => {
    requireGroupAccess(principal, params.groupId);
    return {
      data: await updateGroupMemberAs(
        actor,
        params.groupId,
        params.userId,
        body.role,
      ),
    };
  },
);

export const DELETE = publicApiRoute(
  removeGroupMember,
  async ({ principal, actor, params }) => {
    requireGroupAccess(principal, params.groupId);
    await removeGroupMemberAs(actor, params.groupId, params.userId);
  },
);
