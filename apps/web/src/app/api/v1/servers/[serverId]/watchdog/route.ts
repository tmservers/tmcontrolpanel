import { saveServerWatchdogAs } from "@/actions/database/server-only/watchdog";
import { publicApiRoute } from "@/lib/public-api/route";
import { getWatchdogSettingsAs } from "@/services/database/watchdog";
import { getWatchdog, updateWatchdog } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(getWatchdog, async ({ actor, params }) => ({
  data: await getWatchdogSettingsAs(actor, params.serverId),
}));

export const PUT = publicApiRoute(
  updateWatchdog,
  async ({ actor, params, body }) => {
    const current = await getWatchdogSettingsAs(actor, params.serverId);
    return {
      data: await saveServerWatchdogAs(actor, params.serverId, {
        ...current,
        ...body,
      }),
    };
  },
);
