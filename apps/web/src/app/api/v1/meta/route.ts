import config from "@/lib/config";
import { unauthenticatedApiRoute } from "@/lib/public-api/route";
import { requestOrigin } from "@/lib/request-origin";
import { SITE_NAME } from "@/lib/site";
import { API_KEY_SCOPES } from "@tmcontrolpanel/shared";
import { getMeta, PUBLIC_API_VERSION } from "@tmcontrolpanel/shared/public-api";
import { version } from "../../../../../package.json";

export const GET = unauthenticatedApiRoute(getMeta, async (req) => {
  const botUrl = config.DISCORD_BOT.URL || null;
  return {
    name: SITE_NAME,
    version,
    apiVersion: PUBLIC_API_VERSION,
    scopes: [...API_KEY_SCOPES],
    // Filled in once the panel is an OAuth authorization server
    oauth: null,
    discordBot: { enabled: botUrl !== null, url: botUrl },
    branding: {
      name: SITE_NAME,
      iconUrl: `${requestOrigin(req.headers, req.url)}/branding/icon.svg`,
    },
  };
});
