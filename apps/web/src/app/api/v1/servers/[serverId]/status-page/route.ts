import {
  regenerateServerStatusPageSlugAs,
  saveServerStatusPageAs,
} from "@/actions/database/server-only/status-page";
import { publicApiRoute } from "@/lib/public-api/route";
import { requestOrigin } from "@/lib/request-origin";
import {
  getServerStatusPageAs,
  type ServerStatusPage,
} from "@/services/public-status";
import {
  type ApiStatusPage,
  getStatusPage,
  updateStatusPage,
} from "@tmcontrolpanel/shared/public-api";
import type { NextRequest } from "next/server";

function toApi(req: NextRequest, page: ServerStatusPage): ApiStatusPage {
  return {
    ...page.settings,
    slug: page.slug,
    url: page.slug
      ? `${requestOrigin(req.headers, req.url)}/status/${page.slug}`
      : null,
  };
}

export const GET = publicApiRoute(
  getStatusPage,
  async ({ req, actor, params }) => ({
    data: toApi(req, await getServerStatusPageAs(actor, params.serverId)),
  }),
);

export const PUT = publicApiRoute(
  updateStatusPage,
  async ({ req, actor, params, body }) => {
    const { regenerateSlug, ...changes } = body;
    let page = await getServerStatusPageAs(actor, params.serverId);
    const existed = page.slug !== null;
    // Saving also creates the page, and with it a fresh slug
    if (Object.keys(changes).length > 0 || !existed) {
      page = await saveServerStatusPageAs(actor, params.serverId, {
        ...page.settings,
        ...changes,
      });
    }
    if (regenerateSlug && existed) {
      page = await regenerateServerStatusPageSlugAs(actor, params.serverId);
    }
    return { data: toApi(req, page) };
  },
);
