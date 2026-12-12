import {
  addGroupServerAs,
  removeGroupServerAs,
} from "@/actions/database/server-only/group-admin";
import { requireGroupAccess } from "@/lib/public-api/groups";
import { publicApiRoute } from "@/lib/public-api/route";
import {
  addGroupServer,
  removeGroupServer,
} from "@tmcontrolpanel/shared/public-api";

export const PUT = publicApiRoute(
  addGroupServer,
  async ({ principal, actor, params }) => {
    requireGroupAccess(principal, params.groupId);
    await addGroupServerAs(actor, params.groupId, params.serverId);
  },
);

export const DELETE = publicApiRoute(
  removeGroupServer,
  async ({ principal, actor, params }) => {
    requireGroupAccess(principal, params.groupId);
    await removeGroupServerAs(actor, params.groupId, params.serverId);
  },
);
