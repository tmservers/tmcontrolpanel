import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown> & { id: string };

// Minimal in-memory tables with the Prisma calls the OAuth service makes
const db = vi.hoisted(() => {
  const tables: Record<string, Row[]> = {
    oAuthAuthCodes: [],
    oAuthGrants: [],
    oAuthRefreshTokens: [],
    apiKeys: [],
    webhooks: [],
  };
  const matches = (row: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, want]) => {
      const have = row[key];
      if (want === null) return have == null;
      if (want && typeof want === "object" && "lt" in want) {
        return (have as Date) < (want as { lt: Date }).lt;
      }
      return have === want;
    });
  const table = (name: string) => ({
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = { id: randomUUID(), createdAt: new Date(), ...data } as Row;
      tables[name].push(row);
      return row;
    },
    findUnique: async ({ where }: { where: Record<string, unknown> }) =>
      tables[name].find((r) => matches(r, where)) ?? null,
    findFirst: async ({ where }: { where: Record<string, unknown> }) =>
      tables[name].find((r) => matches(r, where)) ?? null,
    findMany: async ({ where }: { where: Record<string, unknown> }) =>
      tables[name].filter((r) => matches(r, where)),
    update: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => {
      const row = tables[name].find((r) => matches(r, where));
      if (!row) throw new Error("not found");
      Object.assign(row, data);
      return row;
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => {
      const rows = tables[name].filter((r) => matches(r, where));
      rows.forEach((r) => Object.assign(r, data));
      return { count: rows.length };
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      const before = tables[name].length;
      tables[name] = tables[name].filter((r) => !matches(r, where));
      return { count: before - tables[name].length };
    },
  });
  return { tables, table };
});

const mocks = vi.hoisted(() => ({
  takeToken: vi.fn(),
  audit: vi.fn(),
  countServers: vi.fn(),
  config: { DISCORD_BOT: { URL: "https://bot.example.com" } },
}));

const owner = {
  id: "user-1",
  login: "owner",
  nickName: "Owner",
  admin: false,
  permissions: [],
  userServers: [
    { role: "Admin", server: { id: "server-a", name: "A" } },
    { role: "Admin", server: { id: "server-b", name: "B" } },
  ],
  groupMembers: [],
  cloudProjectUsers: [],
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/config", () => ({ default: mocks.config }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/ratelimiter", () => ({ takeRateLimitToken: mocks.takeToken }));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    _roles: string[],
    action: (session: unknown) => Promise<unknown>,
  ) => {
    try {
      return { data: await action(currentSession) };
    } catch (error) {
      return { data: undefined, error: (error as Error).message };
    }
  },
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: mocks.audit,
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    oAuthAuthCodes: db.table("oAuthAuthCodes"),
    oAuthGrants: db.table("oAuthGrants"),
    oAuthRefreshTokens: {
      ...db.table("oAuthRefreshTokens"),
      findUnique: async ({ where }: { where: { hash: string } }) => {
        const token = db.tables.oAuthRefreshTokens.find(
          (r) => r.hash === where.hash,
        );
        if (!token) return null;
        const grant = db.tables.oAuthGrants.find((g) => g.id === token.grantId);
        return { ...token, grant: { ...grant, user: { deletedAt: null } } };
      },
    },
    apiKeys: {
      ...db.table("apiKeys"),
      findUnique: async ({ where }: { where: { hash: string } }) => {
        const key = db.tables.apiKeys.find((r) => r.hash === where.hash);
        return key
          ? {
              serverId: null,
              groupId: null,
              deletedAt: null,
              revokedAt: null,
              lastUsedAt: null,
              createdBy: { login: "owner" },
              user: { login: "owner", deletedAt: null },
              server: null,
              group: null,
              ...key,
            }
          : null;
      },
    },
    webhooks: db.table("webhooks"),
    users: {
      findFirst: async () => ({ id: "user-1" }),
      findUnique: async () => owner,
    },
    servers: {
      findMany: async ({ where }: { where: { id?: { in: string[] } } }) =>
        [
          { id: "server-a", name: "A", description: "" },
          { id: "server-b", name: "B", description: "" },
        ].filter((s) => !where.id || where.id.in.includes(s.id)),
      count: mocks.countServers,
    },
    groups: { findMany: async () => [], count: async () => 0 },
    cloudProjects: { findMany: async () => [] },
    $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
  }),
}));

let currentSession: unknown;

import { decideOAuthAuthorization, revokeOAuthGrant } from "@/actions/oauth";
import { GET as metadata } from "@/app/.well-known/oauth-authorization-server/route";
import { POST as revoke } from "@/app/oauth/revoke/route";
import { POST as token } from "@/app/oauth/token/route";
import { authenticateApiKey } from "@/lib/api-keys/authenticate";
import { resolveAuthorizeRequest } from "@/lib/oauth/authorize-request";
import { s256Challenge } from "@/lib/oauth/pkce";
import { createAuthorizationCode } from "@/lib/oauth/service";
import { NextRequest } from "next/server";

const CALLBACK = "https://bot.example.com/oauth/callback";
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = s256Challenge(VERIFIER);

const authorizeParams = (overrides: Record<string, string> = {}) => ({
  client_id: "discord-bot",
  redirect_uri: CALLBACK,
  response_type: "code",
  scope: "server:read players:write",
  state: "state-123",
  code_challenge: CHALLENGE,
  code_challenge_method: "S256",
  client_context: "My guild",
  ...overrides,
});

function form(
  path: string,
  fields: Record<string, string>,
  ip = "203.0.113.1",
) {
  return new NextRequest(`https://panel.example.com${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "x-real-ip": ip,
    },
    body: new URLSearchParams(fields).toString(),
  });
}

const exchange = (code: string, overrides: Record<string, string> = {}) =>
  token(
    form("/oauth/token", {
      grant_type: "authorization_code",
      client_id: "discord-bot",
      redirect_uri: CALLBACK,
      code_verifier: VERIFIER,
      code,
      ...overrides,
    }),
  );

const refresh = (refreshToken: string, clientId = "discord-bot") =>
  token(
    form("/oauth/token", {
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: refreshToken,
    }),
  );

// Approves the request through the consent action and returns the code from the redirect
async function approve(
  params = authorizeParams(),
  choice: { scopes?: string[]; serverIds?: string[] } = {},
) {
  const result = await decideOAuthAuthorization({
    params,
    decision: "approve",
    scopes: choice.scopes ?? ["server:read", "players:write"],
    serverIds: choice.serverIds ?? [],
    groupIds: [],
  });
  if (result.error) throw new Error(result.error);
  const url = new URL(result.data.redirectUrl);
  expect(url.searchParams.get("state")).toBe("state-123");
  return url.searchParams.get("code")!;
}

beforeEach(() => {
  owner.admin = false;
  for (const rows of Object.values(db.tables)) rows.length = 0;
  vi.clearAllMocks();
  mocks.config.DISCORD_BOT.URL = "https://bot.example.com";
  mocks.takeToken.mockResolvedValue({ allowed: true, retryAfterMs: 0 });
  mocks.countServers.mockImplementation(
    async ({ where }: { where: { id: { in: string[] } } }) =>
      where.id.in.filter((id) => id.startsWith("server-")).length,
  );
  currentSession = {
    user: {
      id: "user-1",
      login: "owner",
      displayName: "Owner",
      accountId: "acc",
      admin: false,
      permissions: [],
      groups: [],
      adminGroups: [],
      projects: [],
      servers: [
        { id: "server-a", name: "A", role: "Admin" },
        { id: "server-b", name: "B", role: "Admin" },
      ],
    },
  };
});

describe("authorization request", () => {
  it("accepts a complete request", () => {
    const result = resolveAuthorizeRequest(authorizeParams());
    expect(result.type).toBe("ok");
  });

  it("never redirects to an unregistered redirect URI", () => {
    for (const redirect_uri of [
      "https://evil.example.com/oauth/callback",
      `${CALLBACK}/`,
      `${CALLBACK}?x=1`,
      "https://bot.example.com/oauth/callback/../x",
    ]) {
      expect(
        resolveAuthorizeRequest(authorizeParams({ redirect_uri })).type,
      ).toBe("error");
    }
  });

  it("rejects an unknown client", () => {
    expect(
      resolveAuthorizeRequest(authorizeParams({ client_id: "other" })).type,
    ).toBe("error");
  });

  it("requires PKCE S256 and state", () => {
    for (const overrides of [
      { code_challenge: "" },
      { code_challenge_method: "plain" },
      { code_challenge: "short" },
      { state: "" },
    ] as Record<string, string>[]) {
      const result = resolveAuthorizeRequest(authorizeParams(overrides));
      expect(result).toMatchObject({
        type: "redirect",
        error: "invalid_request",
      });
    }
  });

  it("rejects unknown scopes", () => {
    expect(
      resolveAuthorizeRequest(authorizeParams({ scope: "server:read root" })),
    ).toMatchObject({ type: "redirect", error: "invalid_scope" });
  });
});

describe("consent decision", () => {
  it("lets the user narrow the scopes but never widen them", async () => {
    const code = await approve(authorizeParams(), { scopes: ["server:read"] });
    expect(db.tables.oAuthAuthCodes[0].scopes).toEqual(["server:read"]);

    const widened = await decideOAuthAuthorization({
      params: authorizeParams({ scope: "server:read" }),
      decision: "approve",
      scopes: ["server:read", "players:write"],
    });
    expect(widened.error).toBeTruthy();
    expect(code).toBeTruthy();
  });

  it("rejects restrictions outside the user's reach", async () => {
    const result = await decideOAuthAuthorization({
      params: authorizeParams(),
      decision: "approve",
      scopes: ["server:read"],
      serverIds: ["other-server"],
    });
    expect(result.error).toBe("Unauthorized");
    expect(db.tables.oAuthAuthCodes).toHaveLength(0);
  });

  it("refuses a panel admin's approval without an explicit choice", async () => {
    owner.admin = true;
    const base = {
      params: authorizeParams(),
      decision: "approve" as const,
      scopes: ["server:read"],
    };
    const refused = await decideOAuthAuthorization(base);
    expect(refused.error).toMatch(/full panel access/);
    expect(db.tables.oAuthAuthCodes).toHaveLength(0);

    const ok = await decideOAuthAuthorization({ ...base, fullAccess: true });
    expect(ok.error).toBeUndefined();
    expect(db.tables.oAuthAuthCodes[0].restrictServerIds ?? null).toBeNull();
  });

  it("stores an empty list for the kind that was not picked", async () => {
    await approve(authorizeParams(), {
      scopes: ["server:read"],
      serverIds: ["server-a"],
    });
    expect(db.tables.oAuthAuthCodes[0].restrictServerIds).toEqual(["server-a"]);
    expect(db.tables.oAuthAuthCodes[0].restrictGroupIds).toEqual([]);
  });

  it("returns access_denied with the state when denied", async () => {
    const result = await decideOAuthAuthorization({
      params: authorizeParams(),
      decision: "deny",
    });
    const url = new URL(result.data!.redirectUrl);
    expect(url.searchParams.get("error")).toBe("access_denied");
    expect(url.searchParams.get("state")).toBe("state-123");
  });

  it("stores the code hashed", async () => {
    const code = await approve();
    expect(db.tables.oAuthAuthCodes[0].hash).not.toBe(code);
    expect(JSON.stringify(db.tables.oAuthAuthCodes)).not.toContain(code);
  });
});

describe("token endpoint", () => {
  it("runs authorize, token, API call, refresh and revoke", async () => {
    const code = await approve(authorizeParams(), {
      scopes: ["server:read"],
      serverIds: ["server-a"],
    });

    const res = await exchange(code);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const tokens = await res.json();
    expect(tokens).toMatchObject({
      token_type: "Bearer",
      expires_in: 3600,
      scope: "server:read",
    });

    const principal = await authenticateApiKey(`Bearer ${tokens.access_token}`);
    expect(principal.target).toEqual({ type: "user", userId: "user-1" });
    expect(principal.scopes).toEqual(["server:read"]);
    expect(principal.servers.map((s) => s.id)).toEqual(["server-a"]);
    expect(principal.actor.displayName).toBe("Owner (via My guild)");

    const refreshed = await (await refresh(tokens.refresh_token)).json();
    expect(refreshed.access_token).not.toBe(tokens.access_token);
    expect(refreshed.refresh_token).not.toBe(tokens.refresh_token);
    await expect(
      authenticateApiKey(`Bearer ${refreshed.access_token}`),
    ).resolves.toBeTruthy();

    const revoked = await revoke(
      form("/oauth/revoke", {
        token: refreshed.refresh_token,
        client_id: "discord-bot",
      }),
    );
    expect(revoked.status).toBe(200);
    await expect(
      authenticateApiKey(`Bearer ${refreshed.access_token}`),
    ).rejects.toThrow("revoked");
    expect((await refresh(refreshed.refresh_token)).status).toBe(400);
  });

  it("rejects a redirect URI that differs from the authorization", async () => {
    const code = await approve();
    const res = await exchange(code, {
      redirect_uri: "https://bot.example.com/other",
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_grant");
    expect(db.tables.oAuthGrants).toHaveLength(0);
  });

  it("rejects a wrong PKCE verifier and burns the code", async () => {
    const code = await approve();
    const bad = await exchange(code, {
      code_verifier: "a".repeat(43),
    });
    expect((await bad.json()).error).toBe("invalid_grant");
    // The right verifier no longer helps: the code is spent
    expect((await exchange(code)).status).toBe(400);
    expect(db.tables.oAuthGrants).toHaveLength(0);
  });

  it("rejects a malformed verifier", async () => {
    const code = await approve();
    const res = await exchange(code, { code_verifier: "short" });
    expect((await res.json()).error).toBe("invalid_grant");
  });

  it("revokes what a replayed code produced", async () => {
    const code = await approve();
    const first = await (await exchange(code)).json();
    const replay = await exchange(code);
    expect(replay.status).toBe(400);
    expect((await replay.json()).error).toBe("invalid_grant");
    await expect(
      authenticateApiKey(`Bearer ${first.access_token}`),
    ).rejects.toThrow("revoked");
    expect((await refresh(first.refresh_token)).status).toBe(400);
  });

  it("rejects an expired code", async () => {
    const code = await createAuthorizationCode({
      userId: "user-1",
      clientId: "discord-bot",
      redirectUri: CALLBACK,
      scopes: ["server:read"],
      restrictions: { serverIds: null, groupIds: null, projectIds: null },
      label: null,
      codeChallenge: CHALLENGE,
      now: new Date(Date.now() - 60 * 60 * 1000),
    });
    expect((await exchange(code)).status).toBe(400);
    expect(db.tables.oAuthGrants).toHaveLength(0);
  });

  it("rejects an unknown code and the wrong client", async () => {
    expect((await exchange("nope")).status).toBe(400);
    const code = await approve();
    const res = await exchange(code, { client_id: "other" });
    expect((await res.json()).error).toBe("invalid_grant");
  });

  it("never grants more scopes than the code carries", async () => {
    const code = await approve(authorizeParams(), { scopes: ["server:read"] });
    const tokens = await (await exchange(code)).json();
    expect(tokens.scope).toBe("server:read");
    expect(db.tables.apiKeys[0].scopes).toEqual(["server:read"]);
  });

  it("revokes the grant when a rotated refresh token is reused", async () => {
    const tokens = await (await exchange(await approve())).json();
    const next = await (await refresh(tokens.refresh_token)).json();

    const reuse = await refresh(tokens.refresh_token);
    expect(reuse.status).toBe(400);
    expect((await reuse.json()).error).toBe("invalid_grant");

    // The newest refresh and access tokens died with the grant
    expect((await refresh(next.refresh_token)).status).toBe(400);
    await expect(
      authenticateApiKey(`Bearer ${next.access_token}`),
    ).rejects.toThrow("revoked");
  });

  it("does not let another client refresh a grant", async () => {
    const tokens = await (await exchange(await approve())).json();
    expect((await refresh(tokens.refresh_token, "other")).status).toBe(400);
    expect((await refresh(tokens.refresh_token)).status).toBe(200);
  });

  it("rejects unsupported grant types and non-form bodies", async () => {
    const res = await token(
      form("/oauth/token", {
        grant_type: "password",
        client_id: "discord-bot",
      }),
    );
    expect((await res.json()).error).toBe("unsupported_grant_type");

    const json = await token(
      new NextRequest("https://panel.example.com/oauth/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(json.status).toBe(400);
  });

  it("rate limits per client address", async () => {
    mocks.takeToken.mockResolvedValue({ allowed: false, retryAfterMs: 4000 });
    const res = await exchange("x");
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("4");
    expect(mocks.takeToken).toHaveBeenCalledWith(
      expect.objectContaining({ key: "oauth:token:203.0.113.1" }),
    );
  });
});

describe("revocation", () => {
  it("ignores tokens of another client and unknown tokens", async () => {
    const tokens = await (await exchange(await approve())).json();
    for (const fields of [
      { token: tokens.access_token, client_id: "other" },
      { token: "tmcr_unknown", client_id: "discord-bot" },
    ]) {
      expect((await revoke(form("/oauth/revoke", fields))).status).toBe(200);
    }
    await expect(
      authenticateApiKey(`Bearer ${tokens.access_token}`),
    ).resolves.toBeTruthy();
  });

  it("lets users revoke their own grants and blocks other users", async () => {
    const tokens = await (await exchange(await approve())).json();
    const grantId = db.tables.oAuthGrants[0].id;

    currentSession = {
      user: { ...(currentSession as { user: object }).user, id: "user-2" },
    };
    const denied = await revokeOAuthGrant(grantId);
    expect(denied.error).toBe("Unauthorized");
    await expect(
      authenticateApiKey(`Bearer ${tokens.access_token}`),
    ).resolves.toBeTruthy();

    // A holder of api-keys:revoke may revoke grants of other users
    currentSession = {
      user: {
        ...(currentSession as { user: object }).user,
        id: "user-2",
        permissions: ["api-keys:revoke"],
      },
    };
    expect((await revokeOAuthGrant(grantId)).error).toBeUndefined();
    await expect(
      authenticateApiKey(`Bearer ${tokens.access_token}`),
    ).rejects.toThrow("revoked");
  });
});

describe("webhook cleanup on revoke", () => {
  it("removes only the webhooks of the revoked grant", async () => {
    await exchange(await approve());
    await exchange(await approve());
    const [first, second] = db.tables.oAuthGrants.map((g) => g.id);
    expect(first).not.toBe(second);
    const hook = (id: string, extra: Record<string, unknown>) => ({
      id,
      name: id,
      enabled: true,
      deletedAt: null,
      serverId: "server-a",
      groupId: null,
      clientId: "discord-bot",
      grantId: first,
      ...extra,
    });
    db.tables.webhooks.push(
      hook("mine", {}),
      hook("same-client-other-grant", { grantId: second }),
      hook("panel-made", { grantId: null, clientId: null }),
      hook("group", { serverId: null, groupId: "group-1" }),
      hook("already-gone", { deletedAt: new Date(0) }),
    );

    expect((await revokeOAuthGrant(first as string)).error).toBeUndefined();

    const byId = (id: string) => db.tables.webhooks.find((h) => h.id === id)!;
    expect(byId("mine")).toMatchObject({ enabled: false });
    expect(byId("mine").deletedAt).toBeInstanceOf(Date);
    expect(byId("group").deletedAt).toBeInstanceOf(Date);
    expect(byId("already-gone").deletedAt).toEqual(new Date(0));
    for (const id of ["same-client-other-grant", "panel-made"]) {
      expect(byId(id)).toMatchObject({ enabled: true, deletedAt: null });
    }
    expect(mocks.audit).toHaveBeenCalledWith(
      null,
      "server-a",
      "server.webhooks.delete",
      expect.objectContaining({ id: "mine", grantId: first }),
    );
    expect(mocks.audit).toHaveBeenCalledWith(
      null,
      "group-1",
      "group.webhooks.delete",
      expect.objectContaining({ id: "group" }),
    );
  });
});

describe("metadata", () => {
  it("advertises the endpoints and S256 only", async () => {
    const res = metadata(
      new NextRequest(
        "https://panel.example.com/.well-known/oauth-authorization-server",
      ),
    );
    const body = await res.json();
    expect(body).toMatchObject({
      issuer: "https://panel.example.com",
      authorization_endpoint: "https://panel.example.com/oauth/authorize",
      token_endpoint: "https://panel.example.com/oauth/token",
      revocation_endpoint: "https://panel.example.com/oauth/revoke",
      code_challenge_methods_supported: ["S256"],
      grant_types_supported: ["authorization_code", "refresh_token"],
    });
  });

  it("is not served without a client", async () => {
    mocks.config.DISCORD_BOT.URL = "";
    const res = metadata(
      new NextRequest(
        "https://panel.example.com/.well-known/oauth-authorization-server",
      ),
    );
    expect(res.status).toBe(404);
  });
});

describe("PKCE", () => {
  it("matches the RFC 7636 test vector", () => {
    expect(s256Challenge(VERIFIER)).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });
});
