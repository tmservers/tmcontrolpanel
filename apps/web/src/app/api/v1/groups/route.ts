import { createGroupAs } from "@/actions/database/server-only/group-admin";
import { requireGroupAccess, requireUserToken } from "@/lib/public-api/groups";
import { publicApiRoute } from "@/lib/public-api/route";
import { getGroupAs, listGroupsAs } from "@/services/database/group-members";
import { createGroup, listGroups } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listGroups,
  async ({ principal, actor, query }) => {
    requireGroupAccess(principal);
    return { data: await listGroupsAs(actor, query) };
  },
);

export const POST = publicApiRoute(
  createGroup,
  async ({ principal, actor, body }) => {
    requireUserToken(principal);
    const id = await createGroupAs(actor, body);
    return { data: await getGroupAs(actor, id, { role: "Admin" }) };
  },
);
