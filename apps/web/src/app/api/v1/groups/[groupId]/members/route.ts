import { addGroupMemberAs } from "@/actions/database/server-only/group-admin";
import { requireGroupAccess } from "@/lib/public-api/groups";
import { publicApiRoute } from "@/lib/public-api/route";
import { getGroupMembersAs } from "@/services/database/group-members";
import {
  addGroupMember,
  listGroupMembers,
} from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listGroupMembers,
  async ({ principal, actor, params }) => {
    requireGroupAccess(principal, params.groupId);
    return { data: await getGroupMembersAs(actor, params.groupId) };
  },
);

export const POST = publicApiRoute(
  addGroupMember,
  async ({ principal, actor, params, body }) => {
    requireGroupAccess(principal, params.groupId);
    const { role, ...target } = body;
    return {
      data: await addGroupMemberAs(actor, params.groupId, target, role),
    };
  },
);
