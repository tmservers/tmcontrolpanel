import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  findMany: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn() },
  getLogger: () => ({ error: vi.fn(), warn: vi.fn() }),
}));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/ratelimiter", () => ({
  takeRateLimitToken: async () => ({ allowed: true, retryAfterMs: 0 }),
}));
vi.mock("@/lib/api-keys/authenticate", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  authenticateApiKey: mocks.authenticate,
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({ auditLogs: { findMany: mocks.findMany } }),
}));

import { GET } from "@/app/api/v1/audit-logs/route";
import type { Actor } from "@/lib/actor";
import { apiKeyClaims, restrictClaims } from "@/lib/api-keys/authenticate";
import { API_KEY_SCOPES, sessionClaimsSchema } from "@tmcontrolpanel/shared";
import { NextRequest } from "next/server";

const serverA = { id: "server-a", name: "A", description: "" };
const serverB = { id: "server-b", name: "B", description: "" };

function actorWith(claims: Record<string, unknown>): Actor {
  return {
    userId: "user-1",
    login: "someone",
    displayName: "Someone",
    claims: sessionClaimsSchema.parse({
      id: "user-1",
      admin: false,
      ...claims,
    }),
    apiKeyId: "key-1",
  };
}

const entry = (n: number, over: object = {}) => ({
  id: `log-${n}`,
  action: "server.settings.edit",
  details: { password: "hunter2", nested: { apiKey: "sk-123" }, name: "x" },
  error: null,
  createdAt: new Date(Date.UTC(2026, 11, 1, 10, 0, 60 - n)),
  user: { login: "admin-login", nickName: "Admin" },
  apiKey: { name: "Bot" },
  targetType: "server",
  targetId: "server-a",
  ...over,
});

function principal(actor: Actor, scopes: string[] = [...API_KEY_SCOPES]) {
  return {
    keyId: "key-1",
    name: "Bot",
    scopes,
    target: { type: "user", userId: "user-1" },
    servers: [serverA],
    actor,
  };
}

function get(query = "") {
  return GET(
    new NextRequest(`http://localhost/api/v1/audit-logs${query}`, {
      headers: { authorization: "Bearer tmcp_x" },
    }),
    { params: Promise.resolve({}) },
  );
}

// The conditions the query was built from, without the soft-delete guard
const conditions = (call = 0): unknown[] =>
  mocks.findMany.mock.calls[call][0].where.AND.slice(1);

const serverScope = (...ids: string[]) => ({
  OR: [{ targetType: "server", targetId: { in: ids } }],
});

beforeEach(() => {
  mocks.authenticate
    .mockReset()
    .mockResolvedValue(principal(actorWith({ admin: true })));
  mocks.findMany.mockReset().mockResolvedValue([entry(1)]);
});

describe("GET /audit-logs access", () => {
  it("needs the audit:read scope", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(
        actorWith({ admin: true }),
        API_KEY_SCOPES.filter((s) => s !== "audit:read"),
      ),
    );
    const res = await get();
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("MissingScope");
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("shows everything to panel admins", async () => {
    expect((await get()).status).toBe(200);
    expect(conditions()).toEqual([]);
  });

  it("shows everything to holders of audit-logs:view", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(actorWith({ permissions: ["audit-logs:view"] })),
    );
    await get();
    expect(conditions()).toEqual([]);
  });

  it("limits a server key to its server", async () => {
    const creator = actorWith({ admin: true });
    mocks.authenticate.mockResolvedValue(
      principal({
        ...creator,
        claims: apiKeyClaims(
          creator,
          { type: "server", serverId: "server-a" },
          [serverA],
        ),
      }),
    );
    await get();
    expect(conditions()).toEqual([serverScope("server-a")]);
  });

  it("limits a group key to its group and its servers", async () => {
    const creator = actorWith({ admin: true });
    mocks.authenticate.mockResolvedValue(
      principal({
        ...creator,
        claims: apiKeyClaims(
          creator,
          { type: "group", groupId: "group-1" },
          [serverA, serverB],
          "G",
        ),
      }),
    );
    await get();
    expect(conditions()).toEqual([
      {
        OR: [
          { targetType: "server", targetId: { in: ["server-a", "server-b"] } },
          { targetType: "group", targetId: { in: ["group-1"] } },
        ],
      },
    ]);
  });

  it("limits members and moderators to nothing and admins to what they administer", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(
        actorWith({
          servers: [
            { id: "server-a", name: "A", role: "Moderator" },
            { id: "server-b", name: "B", role: "Member" },
          ],
        }),
      ),
    );
    const res = await get();
    expect(await res.json()).toEqual({ data: [], nextCursor: null });
    expect(mocks.findMany).not.toHaveBeenCalled();

    mocks.authenticate.mockResolvedValue(
      principal(
        actorWith({
          servers: [{ id: "server-a", name: "A", role: "Admin" }],
          groups: [
            {
              id: "g1",
              role: "Admin",
              servers: [{ id: "server-b", name: "B" }],
            },
            {
              id: "g2",
              role: "Member",
              servers: [{ id: "server-c", name: "C" }],
            },
          ],
        }),
      ),
    );
    await get();
    expect(conditions()).toEqual([
      {
        OR: [
          { targetType: "server", targetId: { in: ["server-a", "server-b"] } },
          { targetType: "group", targetId: { in: ["g1"] } },
        ],
      },
    ]);
  });

  it("applies a user token's restrictions, even to a panel admin", async () => {
    const admin = actorWith({ admin: true, permissions: ["audit-logs:view"] });
    const claims = restrictClaims(
      admin.claims,
      { serverIds: ["server-a"], groupIds: [], projectIds: [] },
      {
        servers: [{ id: "server-a", name: "A" }],
        groups: [],
        projects: [],
      },
    );
    mocks.authenticate.mockResolvedValue(principal({ ...admin, claims }));
    await get();
    expect(conditions()).toEqual([serverScope("server-a")]);
  });

  it("keeps a filter for an unreachable server inside the visible scope", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(
        actorWith({ servers: [{ id: "server-a", name: "A", role: "Admin" }] }),
      ),
    );
    await get("?server=server-b");
    expect(conditions()).toEqual([
      serverScope("server-a"),
      { targetType: "server", targetId: "server-b" },
    ]);
  });
});

describe("GET /audit-logs filters", () => {
  it("applies every filter", async () => {
    await get(
      "?server=server-a&actor=admin-login&action=group.*&from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00%2B01:00",
    );
    expect(conditions()).toEqual([
      { targetType: "server", targetId: "server-a" },
      { user: { OR: [{ id: "admin-login" }, { login: "admin-login" }] } },
      { action: { startsWith: "group." } },
      {
        createdAt: {
          gte: new Date("2026-12-01T00:00:00Z"),
          lt: new Date("2026-12-01T23:00:00Z"),
        },
      },
    ]);
  });

  it("filters by group and exact action", async () => {
    await get("?group=g1&action=group.edit");
    expect(conditions()).toEqual([
      { targetType: "group", targetId: "g1" },
      { action: "group.edit" },
    ]);
  });

  it("rejects malformed input", async () => {
    for (const query of [
      "?server=a&group=b",
      "?action=%25",
      "?actor=a%20b",
      "?from=yesterday",
      "?from=2026-12-02T00:00:00Z&to=2026-12-01T00:00:00Z",
      "?limit=101",
      "?limit=0",
    ]) {
      expect((await get(query)).status, query).toBe(400);
    }
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
});

describe("GET /audit-logs paging", () => {
  it("returns newest first and a cursor only when more remain", async () => {
    mocks.findMany.mockResolvedValue([entry(1), entry(2), entry(3)]);
    const body = await (await get("?limit=2")).json();
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 3,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      }),
    );
    expect(body.data.map((e: { id: string }) => e.id)).toEqual([
      "log-1",
      "log-2",
    ]);
    expect(body.nextCursor).toEqual(expect.any(String));

    mocks.findMany.mockResolvedValue([entry(3)]);
    expect((await (await get("?limit=2")).json()).nextCursor).toBeNull();
  });

  it("resumes strictly after the last entry, so new entries do not shift pages", async () => {
    mocks.findMany.mockResolvedValue([entry(1), entry(2), entry(3)]);
    const { nextCursor } = await (await get("?limit=2")).json();

    mocks.findMany.mockClear();
    await get(`?limit=2&cursor=${nextCursor}`);
    expect(conditions()).toEqual([
      {
        OR: [
          { createdAt: { lt: entry(2).createdAt } },
          { createdAt: entry(2).createdAt, id: { gt: "log-2" } },
        ],
      },
    ]);
  });

  it("rejects a cursor it did not issue", async () => {
    for (const cursor of ["!!!", Buffer.from("x|y").toString("base64url")]) {
      const res = await get(`?cursor=${cursor}`);
      expect(res.status, cursor).toBe(400);
    }
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
});

describe("GET /audit-logs output", () => {
  it("redacts secrets and shows target and via", async () => {
    mocks.findMany.mockResolvedValue([
      entry(1, { targetType: "group", targetId: "g1" }),
    ]);
    const res = await get();
    const body = await res.json();
    expect(body.data[0]).toEqual({
      id: "log-1",
      action: "server.settings.edit",
      actor: { login: "admin-login", nickName: "Admin" },
      via: "Bot",
      target: { type: "group", id: "g1" },
      details: {
        password: "[redacted]",
        nested: { apiKey: "[redacted]" },
        name: "x",
      },
      error: null,
      createdAt: "2026-12-01T10:00:59.000Z",
    });
    expect(JSON.stringify(body)).not.toMatch(/hunter2|sk-123/);
  });
});
