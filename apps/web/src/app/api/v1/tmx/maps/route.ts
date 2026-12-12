import { publicApiRoute, takeBucket } from "@/lib/public-api/route";
import { searchTmxMapsPage } from "@/lib/public-api/tmx";
import { searchTmxMaps } from "@tmcontrolpanel/shared/public-api";

// Cache misses call Trackmania Exchange on the panel's behalf, so each key gets its own bucket
const SEARCHES_PER_MINUTE = 30;

export const GET = publicApiRoute(
  searchTmxMaps,
  async ({ principal, query }) => {
    await takeBucket(
      `tmx-search:${principal.keyId}`,
      SEARCHES_PER_MINUTE,
      SEARCHES_PER_MINUTE,
    );
    return searchTmxMapsPage(query);
  },
);
