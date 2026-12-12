import {
  deleteGroupAs,
  updateGroupAs,
} from "@/actions/database/server-only/group-admin";
import { requireGroupAccess, requireUserToken } from "@/lib/public-api/groups";
import { publicApiRoute } from "@/lib/public-api/route";
import { getGroupAs } from "@/services/database/group-members";
import {
  deleteGroup,
  getGroup,
  updateGroup,
} from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  getGroup,
  async ({ principal, actor, params }) => {
    requireGroupAccess(principal, params.groupId);
    return { data: await getGroupAs(actor, params.groupId) };
  },
);

export const PATCH = publicApiRoute(
  updateGroup,
  async ({ principal, actor, params, body }) => {
    requireGroupAccess(principal, params.groupId);
    await updateGroupAs(actor, params.groupId, body);
    return { data: await getGroupAs(actor, params.groupId) };
  },
);

export const DELETE = publicApiRoute(
  deleteGroup,
  async ({ principal, actor, params }) => {
    requireUserToken(principal);
    await deleteGroupAs(actor, params.groupId);
  },
);
