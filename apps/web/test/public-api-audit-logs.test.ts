import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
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
  getClient: () => ({
    auditLogs: { findMany: mocks.findMany, count: mocks.count },
  }),
}));

import { GET } from "@/app/api/v1/servers/[serverId]/audit-logs/route";
import type { Actor } from "@/lib/actor";
import { apiKeyClaims } from "@/lib/api-keys/authenticate";
import { getServerAuditLogsPageAs } from "@/services/database/audit-logs";
import { API_KEY_SCOPES, sessionClaimsSchema } from "@tmcontrolpanel/shared";
import { NextRequest } from "next/server";

const serverA = { id: "server-a", name: "A", description: "" };
const creator = {
  userId: "user-1",
  login: "creator",
  displayName: "Creator",
  claims: sessionClaimsSchema.parse({
    id: "user-1",
    login: "creator",
    displayName: "Creator",
    admin: true,
  }),
} satisfies Actor;
const keyActor: Actor = {
  ...creator,
  claims: apiKeyClaims(creator, { type: "server", serverId: serverA.id }, [
    serverA,
  ]),
  apiKeyId: "key-1",
};

function userActor(claims: Record<string, unknown>): Actor {
  return {
    ...creator,
    claims: sessionClaimsSchema.parse({
      id: "user-2",
      admin: false,
      ...claims,
    }),
  };
}

const entry = {
  id: "log-1",
  action: "server.settings.edit",
  details: {
    name: "My server",
    password: "hunter2",
    nested: { apiKey: "sk-123", passwordSpectator: "" },
  },
  error: null,
  createdAt: new Date("2026-12-01T10:00:00.000Z"),
  user: { login: "admin-login", nickName: "Admin" },
  apiKey: { name: "Discord bot" },
};

function principal(scopes: string[] = [...API_KEY_SCOPES]) {
  return {
    keyId: "key-1",
    name: "Discord bot",
    scopes,
    target: { type: "server", serverId: serverA.id },
    servers: [serverA],
    actor: keyActor,
  };
}

function get(serverId: string, query = "") {
  return GET(
    new NextRequest(
      `http://localhost/api/v1/servers/${serverId}/audit-logs${query}`,
      { headers: { authorization: "Bearer tmcp_x" } },
    ),
    { params: Promise.resolve({ serverId }) },
  );
}

beforeEach(() => {
  mocks.authenticate.mockReset().mockResolvedValue(principal());
  mocks.findMany.mockReset().mockResolvedValue([entry]);
  mocks.count.mockReset().mockResolvedValue(1);
});

describe("GET /servers/{serverId}/audit-logs", () => {
  it("needs the audit:read scope", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(API_KEY_SCOPES.filter((s) => s !== "audit:read")),
    );
    const res = await get("server-a");
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("MissingScope");
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("refuses servers the key cannot reach", async () => {
    const res = await get("server-b");
    expect(res.status).toBe(403);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("redacts secrets and names the key the change came through", async () => {
    const res = await get("server-a");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      data: [
        {
          id: "log-1",
          action: "server.settings.edit",
          actor: { login: "admin-login", nickName: "Admin" },
          via: "Discord bot",
          details: {
            name: "My server",
            password: "[redacted]",
            nested: { apiKey: "[redacted]", passwordSpectator: "" },
          },
          error: null,
          createdAt: "2026-12-01T10:00:00.000Z",
        },
      ],
      pagination: { page: 1, pageSize: 20, total: 1 },
    });
    expect(JSON.stringify(body)).not.toMatch(/hunter2|sk-123/);
  });

  it("leaves via empty for panel changes", async () => {
    mocks.findMany.mockResolvedValue([{ ...entry, apiKey: null, user: null }]);
    const body = await (await get("server-a")).json();
    expect(body.data[0]).toMatchObject({ actor: null, via: null });
  });

  it("caps the page size", async () => {
    expect((await get("server-a", "?pageSize=101")).status).toBe(400);
    expect((await get("server-a", "?page=0")).status).toBe(400);
    expect(mocks.findMany).not.toHaveBeenCalled();

    expect((await get("server-a", "?page=3&pageSize=100")).status).toBe(200);
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 200, take: 100 }),
    );
  });

  it("rejects malformed filters", async () => {
    for (const query of [
      "?action=server.*.edit",
      "?action=%25",
      "?actor=a%20b",
      "?from=yesterday",
      "?from=2026-12-02T00:00:00Z&to=2026-12-01T00:00:00Z",
    ]) {
      expect((await get("server-a", query)).status, query).toBe(400);
    }
  });

  it("applies the filters within the server", async () => {
    const res = await get(
      "server-a",
      "?actor=admin-login&action=server.players.*&from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00%2B01:00",
    );
    expect(res.status).toBe(200);
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          deletedAt: null,
          targetType: "server",
          targetId: "server-a",
          user: { login: "admin-login" },
          action: { startsWith: "server.players." },
          createdAt: {
            gte: new Date("2026-12-01T00:00:00Z"),
            lt: new Date("2026-12-01T23:00:00Z"),
          },
        },
      }),
    );
  });
});

describe("getServerAuditLogsPageAs", () => {
  const read = (actor: Actor, serverId = "server-a") =>
    getServerAuditLogsPageAs(actor, serverId, {}, 1, 20);

  it("confines a key to its own server", async () => {
    await expect(read(keyActor)).resolves.toBeDefined();
    await expect(read(keyActor, "server-b")).rejects.toMatchObject({
      name: "Unauthorized",
    });
  });

  it("only queries the requested server's entries", async () => {
    await read(keyActor);
    for (const call of [mocks.findMany, mocks.count]) {
      expect(call).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            deletedAt: null,
            targetType: "server",
            targetId: "server-a",
          },
        }),
      );
    }
  });

  it("follows the panel's visibility rules", async () => {
    const member = (role: string) =>
      userActor({ servers: [{ id: "server-a", name: "A", role }] });
    await expect(read(member("Member"))).rejects.toMatchObject({
      name: "Unauthorized",
    });
    await expect(read(member("Moderator"))).rejects.toMatchObject({
      name: "Unauthorized",
    });
    await expect(read(member("Admin"))).resolves.toBeDefined();
    await expect(
      read(
        userActor({
          groups: [
            {
              id: "g",
              role: "Admin",
              servers: [{ id: "server-a", name: "A" }],
            },
          ],
        }),
      ),
    ).resolves.toBeDefined();
    await expect(
      read(userActor({ permissions: ["audit-logs:view"] })),
    ).resolves.toBeDefined();
  });
});
