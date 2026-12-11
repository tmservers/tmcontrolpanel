import { publicApiRoute } from "@/lib/public-api/route";
import { getWatchdogEventsAs } from "@/services/database/watchdog";
import { listWatchdogEvents } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listWatchdogEvents,
  async ({ actor, params, query }) => {
    const log = await getWatchdogEventsAs(actor, params.serverId, query.limit);
    return {
      data: {
        ...log,
        // The contract keeps only the fields it declares for each event type
        events: log.events.map(({ data, ...event }) => ({ ...data, ...event })),
      },
    };
  },
);
