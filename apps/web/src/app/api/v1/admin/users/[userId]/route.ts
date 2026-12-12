import {
  deletePanelUserAs,
  getPanelUserAs,
  updatePanelUserAs,
} from "@/actions/database/server-only/panel-users";
import { requireUserToken } from "@/lib/public-api/groups";
import { publicApiRoute } from "@/lib/public-api/route";
import {
  deletePanelUser,
  getPanelUser,
  updatePanelUser,
} from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  getPanelUser,
  async ({ principal, actor, params }) => {
    requireUserToken(principal);
    return { data: await getPanelUserAs(actor, params.userId) };
  },
);

export const PATCH = publicApiRoute(
  updatePanelUser,
  async ({ principal, actor, params, body }) => {
    requireUserToken(principal);
    return { data: await updatePanelUserAs(actor, params.userId, body) };
  },
);

export const DELETE = publicApiRoute(
  deletePanelUser,
  async ({ principal, actor, params }) => {
    requireUserToken(principal);
    await deletePanelUserAs(actor, params.userId);
  },
);
