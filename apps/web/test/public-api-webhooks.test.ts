import { beforeEach, describe, expect, it, vi } from "vitest";

type Hook = Record<string, any>;

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  hooks: [] as Hook[],
  audit: vi.fn(),
  testWebhook: vi.fn(),
}));

// In-memory webhooks table: enough of Prisma's where/data for these queries
function matches(hook: Hook, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, value]) =>
    key === "deletedAt"
      ? (hook.deletedAt ?? null) === value
      : hook[key] === value,
  );
}
function row(hook: Hook) {
  return {
    ...hook,
    server: hook.serverId ? { id: hook.serverId, name: "A" } : null,
    group: hook.groupId ? { id: hook.groupId, name: "League" } : null,
    createdBy: null,
    deliveries: [],
  };
}
const webhooks = {
  findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
    mocks.hooks.filter((h) => matches(h, where)).map(row),
  ),
  findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
    const hook = mocks.hooks.find((h) => matches(h, where));
    return hook ? row(hook) : null;
  }),
  create: vi.fn(async ({ data }: { data: Hook }) => {
    const hook = {
      id: `hook-${mocks.hooks.length + 1}`,
      enabled: true,
      createdAt: new Date("2026-12-01T00:00:00Z"),
      deletedAt: null,
      ...data,
    };
    mocks.hooks.push(hook);
    return row(hook);
  }),
  update: vi.fn(
    async ({ where, data }: { where: { id: string }; data: Hook }) => {
      const hook = mocks.hooks.find((h) => h.id === where.id)!;
      Object.assign(hook, data);
      return row(hook);
    },
  ),
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(), withAuth: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/ratelimiter", () => ({
  takeRateLimitToken: async () => ({ allowed: true, retryAfterMs: 0 }),
}));
vi.mock("@/lib/api-keys/authenticate", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  authenticateApiKey: mocks.authenticate,
}));
vi.mock("@/lib/server-credentials", () => ({
  encryptServerPassword: (value: string) => `enc:${value}`,
  decryptServerPassword: (value: string) => value.replace(/^enc:/, ""),
  requireServerCredentialsKey: () => {},
}));
vi.mock("@/lib/gbx-service", () => ({
  gbxService: { testWebhook: mocks.testWebhook },
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    webhooks,
    servers: { findFirst: async () => ({ id: "server-a" }) },
    groups: { findFirst: async () => ({ id: "group-1" }) },
  }),
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  withAudit: async (
    write: (tx: unknown) => Promise<unknown>,
    audit: (result: unknown) => unknown[],
  ) => {
    const result = await write({ webhooks });
    mocks.audit(...audit(result));
    return result;
  },
}));

import * as groupRotateRoute from "@/app/api/v1/groups/[groupId]/webhooks/[webhookId]/rotate-secret/route";
import * as groupHookRoute from "@/app/api/v1/groups/[groupId]/webhooks/[webhookId]/route";
import * as groupTestRoute from "@/app/api/v1/groups/[groupId]/webhooks/[webhookId]/test/route";
import * as groupHooksRoute from "@/app/api/v1/groups/[groupId]/webhooks/route";
import * as serverRotateRoute from "@/app/api/v1/servers/[serverId]/webhooks/[webhookId]/rotate-secret/route";
import * as serverHookRoute from "@/app/api/v1/servers/[serverId]/webhooks/[webhookId]/route";
import * as serverTestRoute from "@/app/api/v1/servers/[serverId]/webhooks/[webhookId]/test/route";
import * as serverHooksRoute from "@/app/api/v1/servers/[serverId]/webhooks/route";
import { apiKeyClaims, type ApiKeyTarget } from "@/lib/api-keys/authenticate";
import type { ApiKeyScope } from "@tmcontrolpanel/shared";
import { ctx, req, serverA, serverB } from "./helpers/public-api";

const DISCORD_URL = "https://discord.com/api/webhooks/123/super-secret-token";

const creator = {
  userId: "user-1",
  login: "creator",
  displayName: "Creator",
  claims: { id: "user-1" },
} as never;

// A key principal with real narrowed claims, so the permission checks run for real
function keyPrincipal(
  target: ApiKeyTarget,
  scopes: ApiKeyScope[] = ["webhooks:read", "webhooks:write"],
  extra: Record<string, unknown> = {},
) {
  const servers = target.type === "server" ? [serverA] : [serverA, serverB];
  return {
    keyId: "key-1",
    name: "Bot",
    scopes,
    target,
    servers,
    actor: {
      userId: "user-1",
      login: "creator",
      displayName: "Bot (API key)",
      claims: apiKeyClaims(creator, target, servers, "League"),
      apiKeyId: "key-1",
    },
    ...extra,
  };
}

const groupKey = { type: "group", groupId: "group-1" } as const;
const serverKey = { type: "server", serverId: "server-a" } as const;

function hook(overrides: Hook = {}): Hook {
  return {
    id: "hook-a",
    name: "Feed",
    type: "discord",
    url: `enc:${DISCORD_URL}`,
    secret: null,
    events: ["match.started"],
    enabled: true,
    serverId: "server-a",
    groupId: null,
    clientId: null,
    grantId: null,
    createdById: "user-1",
    createdAt: new Date("2026-12-01T00:00:00Z"),
    deletedAt: null,
    ...overrides,
  };
}

const onServer = (serverId: string, extra: Record<string, string> = {}) =>
  ctx({ serverId, ...extra });
const onGroup = (groupId: string, extra: Record<string, string> = {}) =>
  ctx({ groupId, ...extra });

beforeEach(() => {
  mocks.hooks = [];
  mocks.audit.mockReset();
  mocks.testWebhook.mockReset();
  mocks.authenticate.mockResolvedValue(keyPrincipal(serverKey));
});

describe("v1 webhook scopes", () => {
  it("needs webhooks:read to list and webhooks:write to change", async () => {
    mocks.authenticate.mockResolvedValue(keyPrincipal(serverKey, []));
    let res = await serverHooksRoute.GET(
      req("/servers/server-a/webhooks"),
      onServer("server-a"),
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("MissingScope");

    mocks.authenticate.mockResolvedValue(
      keyPrincipal(serverKey, ["webhooks:read"]),
    );
    res = await serverHooksRoute.GET(
      req("/servers/server-a/webhooks"),
      onServer("server-a"),
    );
    expect(res.status).toBe(200);
    res = await serverHooksRoute.POST(
      req("/servers/server-a/webhooks", {
        method: "POST",
        body: {
          name: "x",
          type: "discord",
          url: DISCORD_URL,
          events: ["map.changed"],
        },
      }),
      onServer("server-a"),
    );
    expect(res.status).toBe(403);
    expect(mocks.hooks).toHaveLength(0);
  });
});

describe("v1 server webhooks", () => {
  it("never return the stored URL or secret", async () => {
    mocks.hooks.push(
      hook(),
      hook({
        id: "hook-b",
        type: "generic",
        url: "enc:https://bot.example.com/panel-events/feed-1?token=abc",
        secret: "enc:whsec_secret",
      }),
    );
    const res = await serverHooksRoute.GET(
      req("/servers/server-a/webhooks"),
      onServer("server-a"),
    );
    const text = await res.text();
    expect(text).not.toContain("super-secret-token");
    expect(text).not.toContain("whsec_");
    expect(text).not.toContain("feed-1");
    const { data } = JSON.parse(text);
    expect(data.map((h: Hook) => [h.url, h.hasSecret])).toEqual([
      ["https://discord.com/…", false],
      ["https://bot.example.com/…", true],
    ]);
  });

  it("returns a generic secret once on create and records the client", async () => {
    mocks.authenticate.mockResolvedValue(
      keyPrincipal(serverKey, ["webhooks:write"], {
        clientId: "discord-bot",
        grantId: "grant-1",
      }),
    );
    const res = await serverHooksRoute.POST(
      req("/servers/server-a/webhooks", {
        method: "POST",
        body: {
          name: "Feed",
          type: "generic",
          url: "https://bot.example.com/panel-events/feed-1",
          events: ["map.changed", "match.finished"],
        },
      }),
      onServer("server-a"),
    );
    expect(res.status).toBe(201);
    const { data } = await res.json();
    expect(data.secret).toMatch(/^whsec_/);
    expect(data.url).toBe("https://bot.example.com/…");
    expect(data.clientId).toBe("discord-bot");
    expect(mocks.hooks[0]).toMatchObject({
      serverId: "server-a",
      groupId: null,
      clientId: "discord-bot",
      grantId: "grant-1",
      secret: `enc:${data.secret}`,
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      "user-1",
      "server-a",
      "server.webhooks.create",
      expect.objectContaining({ clientId: "discord-bot" }),
    );

    const read = await serverHookRoute.GET(
      req(`/servers/server-a/webhooks/${data.id}`),
      onServer("server-a", { webhookId: data.id }),
    );
    expect(JSON.stringify(await read.json())).not.toContain("whsec_");
  });

  it("refuses Discord hooks with other URLs, and keys without a client store none", async () => {
    let res = await serverHooksRoute.POST(
      req("/servers/server-a/webhooks", {
        method: "POST",
        body: {
          name: "Feed",
          type: "discord",
          url: "https://example.com/hook",
          events: ["map.changed"],
        },
      }),
      onServer("server-a"),
    );
    expect(res.status).toBe(400);

    res = await serverHooksRoute.POST(
      req("/servers/server-a/webhooks", {
        method: "POST",
        body: {
          name: "Feed",
          type: "discord",
          url: DISCORD_URL,
          events: ["map.changed"],
        },
      }),
      onServer("server-a"),
    );
    expect(res.status).toBe(201);
    expect((await res.json()).data.secret).toBeNull();
    expect(mocks.hooks[0].clientId).toBeNull();
  });

  it("refuses servers outside the key", async () => {
    const res = await serverHooksRoute.GET(
      req("/servers/server-b/webhooks"),
      onServer("server-b"),
    );
    expect(res.status).toBe(403);
  });

  it("only reaches webhooks of the server in the path", async () => {
    // A group key reaches both servers, but a webhook belongs to exactly one
    mocks.authenticate.mockResolvedValue(keyPrincipal(groupKey));
    mocks.hooks.push(hook({ serverId: "server-b" }));
    const path = onServer("server-a", { webhookId: "hook-a" });
    const url = "/servers/server-a/webhooks/hook-a";

    expect((await serverHookRoute.GET(req(url), path)).status).toBe(404);
    expect(
      (
        await serverHookRoute.PATCH(
          req(url, { method: "PATCH", body: { enabled: false } }),
          path,
        )
      ).status,
    ).toBe(404);
    expect(
      (await serverHookRoute.DELETE(req(url, { method: "DELETE" }), path))
        .status,
    ).toBe(404);
    expect(
      (await serverTestRoute.POST(req(`${url}/test`, { method: "POST" }), path))
        .status,
    ).toBe(404);
    expect(mocks.hooks[0]).toMatchObject({ enabled: true, deletedAt: null });
    expect(mocks.testWebhook).not.toHaveBeenCalled();

    // The group's own webhooks are not server webhooks either
    mocks.hooks[0] = hook({ serverId: null, groupId: "group-1" });
    expect((await serverHookRoute.GET(req(url), path)).status).toBe(404);
  });

  it("patches only the given fields and soft deletes", async () => {
    mocks.hooks.push(hook());
    const path = onServer("server-a", { webhookId: "hook-a" });
    const url = "/servers/server-a/webhooks/hook-a";
    let res = await serverHookRoute.PATCH(
      req(url, { method: "PATCH", body: { enabled: false } }),
      path,
    );
    expect(res.status).toBe(200);
    expect(mocks.hooks[0]).toMatchObject({
      name: "Feed",
      url: `enc:${DISCORD_URL}`,
      events: ["match.started"],
      enabled: false,
    });

    res = await serverHookRoute.DELETE(req(url, { method: "DELETE" }), path);
    expect(res.status).toBe(204);
    expect(mocks.hooks[0].deletedAt).toBeInstanceOf(Date);
    expect((await serverHookRoute.GET(req(url), path)).status).toBe(404);
  });

  it("sends test deliveries through the GBX service", async () => {
    mocks.hooks.push(hook());
    mocks.testWebhook.mockResolvedValue({
      ok: true,
      status: 204,
      error: null,
      durationMs: 12,
    });
    const res = await serverTestRoute.POST(
      req("/servers/server-a/webhooks/hook-a/test", { method: "POST" }),
      onServer("server-a", { webhookId: "hook-a" }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).data.ok).toBe(true);
    expect(mocks.testWebhook).toHaveBeenCalledWith("hook-a", {
      id: "server-a",
      name: "A",
    });
  });
});

describe("v1 group webhooks", () => {
  it("are only for keys of that group", async () => {
    mocks.hooks.push(hook({ id: "g", serverId: null, groupId: "group-1" }));
    for (const target of [
      serverKey,
      { type: "group", groupId: "group-2" } as const,
    ]) {
      mocks.authenticate.mockResolvedValue(keyPrincipal(target));
      expect(
        (
          await groupHooksRoute.GET(
            req("/groups/group-1/webhooks"),
            onGroup("group-1"),
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await groupHookRoute.DELETE(
            req("/groups/group-1/webhooks/g", { method: "DELETE" }),
            onGroup("group-1", { webhookId: "g" }),
          )
        ).status,
      ).toBe(403);
    }
    expect(mocks.hooks[0].deletedAt).toBeNull();

    mocks.authenticate.mockResolvedValue(keyPrincipal(groupKey));
    const res = await groupHooksRoute.GET(
      req("/groups/group-1/webhooks"),
      onGroup("group-1"),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).data.map((h: Hook) => h.target)).toEqual([
      { type: "group", id: "group-1", name: "League" },
    ]);
  });

  it("create on the group and never reach server webhooks", async () => {
    mocks.authenticate.mockResolvedValue(keyPrincipal(groupKey));
    const res = await groupHooksRoute.POST(
      req("/groups/group-1/webhooks", {
        method: "POST",
        body: {
          name: "League feed",
          type: "discord",
          url: DISCORD_URL,
          events: ["match.finished"],
        },
      }),
      onGroup("group-1"),
    );
    expect(res.status).toBe(201);
    expect(mocks.hooks[0]).toMatchObject({
      groupId: "group-1",
      serverId: null,
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      "user-1",
      "group-1",
      "group.webhooks.create",
      expect.anything(),
    );

    mocks.hooks.push(hook({ id: "srv" }));
    const path = onGroup("group-1", { webhookId: "srv" });
    expect(
      (await groupHookRoute.GET(req("/groups/group-1/webhooks/srv"), path))
        .status,
    ).toBe(404);
    expect(
      (
        await groupTestRoute.POST(
          req("/groups/group-1/webhooks/srv/test", { method: "POST" }),
          path,
        )
      ).status,
    ).toBe(404);
  });
});

describe("v1 webhook secret rotation", () => {
  const generic = (overrides: Hook = {}) =>
    hook({
      id: "gen",
      type: "generic",
      url: "enc:https://bot.example.com/panel-events",
      secret: "enc:whsec_old",
      ...overrides,
    });
  const rotate = (hookId = "gen", serverId = "server-a") =>
    serverRotateRoute.POST(
      req(`/servers/${serverId}/webhooks/${hookId}/rotate-secret`, {
        method: "POST",
      }),
      onServer(serverId, { webhookId: hookId }),
    );

  it("returns the new secret once and stores it encrypted", async () => {
    mocks.hooks.push(generic());
    const res = await rotate();
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.secret).toMatch(/^whsec_/);
    expect(data.secret).not.toBe("whsec_old");
    expect(mocks.hooks[0].secret).toBe(`enc:${data.secret}`);
    expect(mocks.audit).toHaveBeenCalledWith(
      "user-1",
      "server-a",
      "server.webhooks.rotate-secret",
      expect.anything(),
    );

    const read = await serverHookRoute.GET(
      req("/servers/server-a/webhooks/gen"),
      onServer("server-a", { webhookId: "gen" }),
    );
    expect(JSON.stringify(await read.json())).not.toContain(data.secret);
  });

  it("needs webhooks:write", async () => {
    mocks.hooks.push(generic());
    mocks.authenticate.mockResolvedValue(
      keyPrincipal(serverKey, ["webhooks:read"]),
    );
    expect((await rotate()).status).toBe(403);
    expect(mocks.hooks[0].secret).toBe("enc:whsec_old");
  });

  it("refuses Discord webhooks and other servers' webhooks", async () => {
    mocks.hooks.push(hook({ id: "disc" }), generic({ serverId: "server-b" }));
    expect((await rotate("disc")).status).toBe(400);
    mocks.authenticate.mockResolvedValue(keyPrincipal(groupKey));
    // A group key reaches both servers, but the webhook is not on the path's server
    expect((await rotate("gen", "server-a")).status).toBe(404);
    expect(mocks.hooks[1].secret).toBe("enc:whsec_old");
  });

  it("is limited to keys of the group for group webhooks", async () => {
    mocks.hooks.push(generic({ serverId: null, groupId: "group-1" }));
    const call = () =>
      groupRotateRoute.POST(
        req("/groups/group-1/webhooks/gen/rotate-secret", { method: "POST" }),
        onGroup("group-1", { webhookId: "gen" }),
      );
    mocks.authenticate.mockResolvedValue(keyPrincipal(serverKey));
    expect((await call()).status).toBe(403);
    expect(mocks.hooks[0].secret).toBe("enc:whsec_old");

    mocks.authenticate.mockResolvedValue(keyPrincipal(groupKey));
    const res = await call();
    expect(res.status).toBe(200);
    expect((await res.json()).data.secret).toMatch(/^whsec_/);
    expect(mocks.hooks[0].secret).not.toBe("enc:whsec_old");

    // A server webhook is not reachable through the group path
    mocks.hooks.push(generic({ id: "srv" }));
    const wrong = await groupRotateRoute.POST(
      req("/groups/group-1/webhooks/srv/rotate-secret", { method: "POST" }),
      onGroup("group-1", { webhookId: "srv" }),
    );
    expect(wrong.status).toBe(404);
  });
});
