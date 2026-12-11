import rateLimit from "@fastify/rate-limit";
import { WS_PROTOCOL_VERSION } from "@tmcontrolpanel/shared";
import type { FastifyInstance } from "fastify";
import type { WebSocket } from "ws";
import type { ServerGateway } from "../../core/cluster/gateway";
import { metrics } from "../../core/metrics";
import { channels, CloseCode, type ChannelDefinition } from "./channels";
import type { TicketVerifier } from "./ticket-verifier";

export interface WsRouteOptions {
  gateway: ServerGateway;
  tickets: TicketVerifier;
  // Browser origins allowed to open sockets; empty allows any. Clients without an Origin
  // header (integrations, not browsers) still need a valid ticket.
  allowedOrigins: string[];
  heartbeatMs: number;
  // Permissions are only checked on connect, so every socket is closed after about this long
  maxLifetimeMs: number;
}

const wsOpen = metrics.gauge(
  "tmcp_ws_connections",
  "Open live WebSocket connections, by channel",
);
const wsOpened = metrics.counter(
  "tmcp_ws_connections_total",
  "Live WebSocket connections accepted, by channel",
);
const wsSent = metrics.counter(
  "tmcp_ws_messages_sent_total",
  "Live WebSocket messages sent, by channel",
);

function keepAlive(socket: WebSocket, intervalMs: number): () => void {
  let alive = true;
  socket.on("pong", () => (alive = true));
  const timer = setInterval(() => {
    if (!alive) {
      socket.terminate();
      return;
    }
    alive = false;
    socket.ping();
  }, intervalMs);
  return () => clearInterval(timer);
}

export async function wsRoutes(app: FastifyInstance, opts: WsRouteOptions) {
  // Limit connection attempts across all channels before upgrades and ticket verification.
  // Registration stays inside this scope so health and internal routes are unaffected.
  await app.register(rateLimit, {
    max: 120,
    timeWindow: "1 minute",
    hook: "onRequest",
  });
  const register = (channel: ChannelDefinition) => {
    const labels = { channel: channel.path };
    app.get(channel.path, { websocket: true }, async (socket, request) => {
      const close = (code: number, reason: string) => {
        if (socket.readyState === socket.OPEN) socket.close(code, reason);
      };

      const origin = request.headers.origin;
      // Browsers always send Origin on a socket handshake, so a missing one is not a browser
      if (
        origin &&
        opts.allowedOrigins.length > 0 &&
        !opts.allowedOrigins.includes(origin)
      ) {
        return close(CloseCode.Forbidden, "Origin not allowed");
      }

      const ticket = (request.query as Record<string, string | undefined>)
        .ticket;
      if (!ticket) return close(CloseCode.Unauthorized, "Missing ticket");

      let claims;
      try {
        const path = (request.raw.url ?? "").split("?")[0];
        claims = await opts.tickets.verify(ticket, path);
      } catch (error) {
        request.log.debug({ err: error }, "Rejected WS ticket");
        return close(CloseCode.Unauthorized, "Invalid ticket");
      }

      let result;
      try {
        result = await channel.open({
          claims,
          params: request.params as Record<string, string>,
          gateway: opts.gateway,
          send: (message) => {
            if (socket.readyState !== socket.OPEN) return;
            socket.send(JSON.stringify({ ...message, v: WS_PROTOCOL_VERSION }));
            wsSent.inc(labels);
          },
          close,
        });
      } catch (error) {
        request.log.warn({ err: error }, "Could not open WS channel");
        return close(1011, "Could not load the server state");
      }

      if (!result.ok) return close(result.code, result.reason);
      // The client may have gone while the channel was loading
      if (socket.readyState !== socket.OPEN) return result.cleanup();

      wsOpened.inc(labels);
      wsOpen.inc(labels);
      const stopHeartbeat = keepAlive(socket, opts.heartbeatMs);
      // Jitter, so sockets opened together don't all reconnect at once
      const lifetime = opts.maxLifetimeMs * (0.9 + Math.random() * 0.2);
      const expiry = setTimeout(
        () => close(CloseCode.Reauthenticate, "Session refresh"),
        lifetime,
      );
      socket.once("close", () => {
        clearTimeout(expiry);
        stopHeartbeat();
        wsOpen.dec(labels);
        result.cleanup();
      });
    });
  };

  channels.forEach(register);
}
