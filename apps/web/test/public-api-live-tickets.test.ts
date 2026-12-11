import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  takeToken: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/ratelimiter", () => ({ takeRateLimitToken: mocks.takeToken }));
vi.mock("@/lib/api-keys/authenticate", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  authenticateApiKey: mocks.authenticate,
}));

import * as ticketsRoute from "@/app/api/v1/live-tickets/route";
import { apiKeyClaims } from "@/lib/api-keys/authenticate";
import config from "@/lib/config";
import {
  type ApiKeyScope,
  canViewServer,
  sessionClaimsSchema,
  verifyWsTicket,
} from "@tmcontrolpanel/shared";
import { ctx, req, serverA, serverB } from "./helpers/public-api";

const SECRET = "live-ticket-secret-".padEnd(40, "x");

// A server key for server A, created by an admin of A and B; its claims only hold A
function serverKey(scopes: ApiKeyScope[] = ["live:read"]) {
  const creator = {
    userId: "user-1",
    login: "creator",
    displayName: "Creator",
    claims: sessionClaimsSchema.parse({
      id: "user-1",
      login: "creator",
      displayName: "Creator",
      admin: true,
      servers: [
        { id: serverA.id, name: serverA.name, role: "Admin" },
        { id: serverB.id, name: serverB.name, role: "Admin" },
      ],
    }),
  };
  const target = { type: "server" as const, serverId: serverA.id };
  return {
    keyId: "key-1",
    name: "Bot",
    scopes,
    target,
    servers: [serverA],
    actor: {
      userId: creator.userId,
      login: creator.login,
      displayName: "Bot (API key)",
      claims: apiKeyClaims(creator, target, [serverA]),
      apiKeyId: "key-1",
    },
  };
}

const post = (body: unknown) =>
  ticketsRoute.POST(req("/live-tickets", { method: "POST", body }), ctx());

beforeEach(() => {
  vi.clearAllMocks();
  config.GBX_SERVICE.WS_TICKET_SECRET = SECRET;
  config.GBX_SERVICE.WS_URL = "wss://gbx.example.com";
  mocks.takeToken.mockResolvedValue({ allowed: true, retryAfterMs: 0 });
  mocks.authenticate.mockResolvedValue(serverKey());
});

describe("v1 live tickets", () => {
  it("signs a path-bound ticket from the key's narrowed claims", async () => {
    const res = await post({ channel: "live", serverId: serverA.id });
    expect(res.status).toBe(201);
    const { data } = await res.json();
    expect(data).toMatchObject({
      url: "wss://gbx.example.com",
      path: `/ws/live/${serverA.id}`,
    });
    const expiresIn = Date.parse(data.expiresAt) - Date.now();
    expect(expiresIn).toBeGreaterThan(50_000);
    expect(expiresIn).toBeLessThanOrEqual(60_000);

    const verified = await verifyWsTicket(data.ticket, SECRET);
    expect(verified.path).toBe(`/ws/live/${serverA.id}`);
    expect(verified.claims.admin).toBe(false);
    expect(verified.claims.servers.map((s) => s.id)).toEqual([serverA.id]);
    expect(verified.claims.groups).toEqual([]);
    expect(canViewServer(verified.claims, serverB.id)).toBe(false);
  });

  it("issues a servers ticket without a server", async () => {
    const res = await post({ channel: "servers" });
    const { data } = await res.json();
    expect(data.path).toBe("/ws/servers");
    expect((await verifyWsTicket(data.ticket, SECRET)).path).toBe(
      "/ws/servers",
    );
  });

  it("needs the live:read scope", async () => {
    mocks.authenticate.mockResolvedValue(serverKey(["players:read"]));
    const res = await post({ channel: "map", serverId: serverA.id });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("MissingScope");
  });

  it("needs players:read for the players channel", async () => {
    let res = await post({ channel: "players", serverId: serverA.id });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("MissingScope");

    mocks.authenticate.mockResolvedValue(
      serverKey(["live:read", "players:read"]),
    );
    res = await post({ channel: "players", serverId: serverA.id });
    expect(res.status).toBe(201);
    expect((await res.json()).data.path).toBe(`/ws/players/${serverA.id}`);
  });

  it("refuses a server the key cannot reach, even one its creator can", async () => {
    const res = await post({ channel: "live", serverId: serverB.id });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("Unauthorized");
  });

  it("requires a server for server channels", async () => {
    const res = await post({ channel: "live" });
    expect(res.status).toBe(400);
    expect((await res.json()).error.issues[0].path).toBe("body.serverId");
  });

  it("limits tickets per key", async () => {
    mocks.takeToken.mockImplementation(async ({ key }: { key: string }) =>
      key.startsWith("live-ticket:")
        ? { allowed: false, retryAfterMs: 4000 }
        : { allowed: true, retryAfterMs: 0 },
    );
    const res = await post({ channel: "servers" });
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("4");
    expect(mocks.takeToken).toHaveBeenCalledWith(
      expect.objectContaining({ key: "live-ticket:key-1", ratePerMinute: 30 }),
    );
  });
});
