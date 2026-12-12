import { acknowledgeWatchdogAs } from "@/actions/database/server-only/watchdog";
import { publicApiRoute } from "@/lib/public-api/route";
import { acknowledgeWatchdog } from "@tmcontrolpanel/shared/public-api";

export const POST = publicApiRoute(
  acknowledgeWatchdog,
  async ({ actor, params }) => {
    await acknowledgeWatchdogAs(actor, params.serverId);
  },
);
