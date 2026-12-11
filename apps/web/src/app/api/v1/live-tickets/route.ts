import { hasApiKeyScope } from "@/lib/api-keys/authenticate";
import config from "@/lib/config";
import { publicApiRoute, takeBucket } from "@/lib/public-api/route";
import { ServerError } from "@/types/responses";
import {
  signWsTicket,
  WS_TICKET_TTL_SECONDS,
  wsPaths,
} from "@tmcontrolpanel/shared";
import { createLiveTicket } from "@tmcontrolpanel/shared/public-api";

// Integrations reconnect every few minutes per channel; this leaves room for a group's failover
const TICKETS_PER_MINUTE = 30;

export const POST = publicApiRoute(
  createLiveTicket,
  async ({ principal, actor, body }) => {
    await takeBucket(
      `live-ticket:${principal.keyId}`,
      TICKETS_PER_MINUTE,
      TICKETS_PER_MINUTE,
    );

    // The GBX service would let the key's narrowed claims see players, so the scope is checked here
    if (
      body.channel === "players" &&
      !hasApiKeyScope(principal, "players:read")
    ) {
      throw new ServerError(
        "This key lacks the players:read scope",
        "MissingScope",
      );
    }

    let path: string;
    if (body.channel === "servers") {
      path = wsPaths.servers;
    } else {
      // The server comes from the body, so publicApiRoute has not checked it
      const serverId = body.serverId!;
      if (!principal.servers.some((s) => s.id === serverId)) {
        throw new ServerError(
          "This key cannot reach this server",
          "Unauthorized",
        );
      }
      path = wsPaths[body.channel](serverId);
    }

    const expiresAt = new Date(Date.now() + WS_TICKET_TTL_SECONDS * 1000);
    // Bound to the path, so a live ticket cannot open the players or notifications channel
    const ticket = await signWsTicket(
      actor.claims,
      config.GBX_SERVICE.WS_TICKET_SECRET,
      WS_TICKET_TTL_SECONDS,
      { path },
    );

    return {
      data: {
        ticket,
        url: config.GBX_SERVICE.WS_URL,
        path,
        expiresAt: expiresAt.toISOString(),
      },
    };
  },
);
