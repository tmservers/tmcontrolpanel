import { serverPermissions } from "@tmcontrolpanel/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findKey: vi.fn(),
  updateKey: vi.fn(),
  findUser: vi.fn(),
  findGroups: vi.fn(),
  findServers: vi.fn(),
  findProjects: vi.fn(),
  takeToken: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    apiKeys: { findUnique: mocks.findKey, update: mocks.updateKey },
    users: { findUnique: mocks.findUser },
    groups: { findMany: mocks.findGroups },
    servers: { findMany: mocks.findServers },
    cloudProjects: { findMany: mocks.findProjects },
  }),
}));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn() },
}));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/ratelimiter", () => ({ takeRateLimitToken: mocks.takeToken }));

import { actorHasPermission } from "@/lib/actor";
import {
  authenticateApiKey,
  restrictClaims,
} from "@/lib/api-keys/authenticate";
import { generateApiKeyToken } from "@/lib/api-keys/token";
import { publicApiRoute } from "@/lib/public-api/route";
import { getServer, kickPlayer } from "@tmcontrolpanel/shared/public-api";
import { NextRequest } from "next/server";

const NOW = new Date("2026-12-16T12:00:00Z");
const serverA = { id: "server-a", name: "A", description: "a" };
const serverB = { id: "server-b", name: "B", description: "b" };
const serverC = { id: "server-c", name: "C", description: "c" };
const allServers = [serverA, serverB, serverC];
const admin = [...serverPermissions.admin];
const moderator = [...serverPermissions.moderator];
const { token } = generateApiKeyToken();
const header = `Bearer ${token}`;
const brief = ({ id, name }: { id: string; name: string }) => ({ id, name });

function userToken(overrides: Record<string, unknown> = {}) {
  return {
    id: "token-1",
    name: "Script",
    scopes: ["server:read", "players:write"],
    serverId: null,
    groupId: null,
    userId: "user-1",
    label: null,
    restrictServerIds: null,
    restrictGroupIds: null,
    restrictProjectIds: null,
    expiresAt: null,
    revokedAt: null,
    deletedAt: null,
    lastUsedAt: null,
    createdBy: { login: "owner" },
    user: { login: "owner", deletedAt: null },
    server: null,
    group: null,
    ...overrides,
  };
}

function owner(overrides: Record<string, unknown> = {}) {
  return {
    id: "user-1",
    login: "owner",
    nickName: "Owner",
    admin: false,
    permissions: ["users:edit"],
    userServers: [
      { role: "Admin", server: brief(serverA) },
      { role: "Moderator", server: brief(serverB) },
    ],
    groupMembers: [],
    cloudProjectUsers: [],
    ...overrides,
  };
}

const league = (role: string) => ({
  role,
  group: {
    id: "group-1",
    name: "League",
    groupServers: [{ server: brief(serverC) }],
  },
});

function req(path: string, method = "GET", body?: unknown) {
  return new NextRequest(`http://localhost/api/v1${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { authorization: header },
  });
}

const handler = vi.fn(async () => undefined);
const kick = (serverId: string) =>
  publicApiRoute(kickPlayer, handler)(
    req(`/servers/${serverId}/players/p1/kick`, "POST", {}),
    { params: Promise.resolve({ serverId, login: "p1" }) },
  );
const read = (serverId: string) =>
  publicApiRoute(getServer, async () => ({ data: serverA }))(
    req(`/servers/${serverId}`),
    { params: Promise.resolve({ serverId }) },
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findGroups.mockResolvedValue([]);
  mocks.findProjects.mockResolvedValue([]);
  mocks.updateKey.mockResolvedValue({});
  mocks.takeToken.mockResolvedValue({ allowed: true, retryAfterMs: 0 });
  mocks.findUser.mockResolvedValue(owner());
  mocks.findKey.mockResolvedValue(userToken());
  // Honours the id filter the way the database would
  mocks.findServers.mockImplementation(
    async ({ where }: { where: { id?: { in: string[] } } }) =>
      allServers.filter((s) => !where.id || where.id.in.includes(s.id)),
  );
});

describe("user tokens", () => {
  it("act as the user with their live roles", async () => {
    const { actor, servers, target } = await authenticateApiKey(header, NOW);

    expect(target).toEqual({ type: "user", userId: "user-1" });
    expect(servers.map((s) => s.id)).toEqual([serverA.id, serverB.id]);
    expect(actor).toMatchObject({
      userId: "user-1",
      login: "owner",
      displayName: "Owner (via personal token)",
      apiKeyId: "token-1",
    });
    expect(actorHasPermission(actor, admin, serverA.id)).toBe(true);
    expect(actorHasPermission(actor, moderator, serverB.id)).toBe(true);
    expect(actorHasPermission(actor, admin, serverB.id)).toBe(false);
    expect(actorHasPermission(actor, moderator, serverC.id)).toBe(false);
  });

  it("name the client label in the actor", async () => {
    mocks.findKey.mockResolvedValue(userToken({ label: "Discord: League" }));
    const { actor } = await authenticateApiKey(header, NOW);
    expect(actor.displayName).toBe("Owner (via Discord: League)");
  });

  it("lose a server as soon as the user is removed from it", async () => {
    expect((await kick(serverB.id)).status).toBe(204);

    mocks.findUser.mockResolvedValue(
      owner({ userServers: [{ role: "Admin", server: brief(serverA) }] }),
    );
    const res = await kick(serverB.id);
    expect(res.status).toBe(403);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("lose admin rights as soon as the user is demoted", async () => {
    mocks.findUser.mockResolvedValue(
      owner({ userServers: [{ role: "Moderator", server: brief(serverA) }] }),
    );
    const { actor } = await authenticateApiKey(header, NOW);
    expect(actorHasPermission(actor, admin, serverA.id)).toBe(false);
    expect(actorHasPermission(actor, moderator, serverA.id)).toBe(true);
  });

  it("need the scope even when the user is an admin", async () => {
    mocks.findUser.mockResolvedValue(owner({ admin: true }));
    mocks.findKey.mockResolvedValue(userToken({ scopes: ["players:read"] }));

    const res = await kick(serverA.id);
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("MissingScope");
    expect(handler).not.toHaveBeenCalled();
  });

  it("keep a panel admin's unrestricted reach", async () => {
    mocks.findUser.mockResolvedValue(owner({ admin: true, userServers: [] }));
    const { actor, servers } = await authenticateApiKey(header, NOW);
    expect(actor.claims.admin).toBe(true);
    expect(servers.map((s) => s.id)).toEqual(allServers.map((s) => s.id));
  });

  it("enforce the server allow-list", async () => {
    mocks.findKey.mockResolvedValue(
      userToken({ restrictServerIds: [serverA.id] }),
    );
    const { actor, servers } = await authenticateApiKey(header, NOW);

    expect(servers.map((s) => s.id)).toEqual([serverA.id]);
    expect(actorHasPermission(actor, moderator, serverB.id)).toBe(false);
    expect(actorHasPermission(actor, ["users:edit"])).toBe(false);
    expect((await read(serverA.id)).status).toBe(200);
    expect((await read(serverB.id)).status).toBe(403);
  });

  it("filter group servers by the server allow-list", async () => {
    mocks.findUser.mockResolvedValue(
      owner({ userServers: [], groupMembers: [league("Admin")] }),
    );
    mocks.findKey.mockResolvedValue(
      userToken({ restrictServerIds: [serverA.id] }),
    );
    const { actor, servers } = await authenticateApiKey(header, NOW);
    expect(servers).toEqual([]);
    expect(actorHasPermission(actor, moderator, serverC.id)).toBe(false);
  });

  it("enforce the group allow-list", async () => {
    mocks.findUser.mockResolvedValue(
      owner({ userServers: [], groupMembers: [league("Admin")] }),
    );
    mocks.findKey.mockResolvedValue(
      userToken({ restrictGroupIds: ["group-1"] }),
    );
    const { actor, servers } = await authenticateApiKey(header, NOW);
    expect(servers.map((s) => s.id)).toEqual([serverC.id]);
    expect(actorHasPermission(actor, admin, serverC.id)).toBe(true);

    mocks.findKey.mockResolvedValue(
      userToken({ restrictGroupIds: ["group-2"] }),
    );
    await expect(authenticateApiKey(header, NOW)).rejects.toMatchObject({
      name: "InvalidApiKey",
    });
  });

  it("confine a restricted panel admin to the listed servers", async () => {
    mocks.findUser.mockResolvedValue(owner({ admin: true, userServers: [] }));
    mocks.findKey.mockResolvedValue(
      userToken({ restrictServerIds: [serverC.id], restrictGroupIds: [] }),
    );
    const { actor, servers } = await authenticateApiKey(header, NOW);

    expect(actor.claims.admin).toBe(false);
    expect(servers.map((s) => s.id)).toEqual([serverC.id]);
    expect(actorHasPermission(actor, admin, serverC.id)).toBe(true);
    expect(actorHasPermission(actor, moderator, serverA.id)).toBe(false);
  });

  it("reach nothing of a kind whose stored list is empty", async () => {
    mocks.findUser.mockResolvedValue(
      owner({ userServers: [], groupMembers: [league("Admin")] }),
    );
    // Group-only token: no direct servers, the group's servers stay reachable
    mocks.findKey.mockResolvedValue(
      userToken({ restrictServerIds: [], restrictGroupIds: ["group-1"] }),
    );
    const groupOnly = await authenticateApiKey(header, NOW);
    expect(groupOnly.servers.map((s) => s.id)).toEqual([serverC.id]);

    // Server-only token for a panel admin: no group access, only the listed server
    mocks.findUser.mockResolvedValue(owner({ admin: true, userServers: [] }));
    mocks.findKey.mockResolvedValue(
      userToken({ restrictServerIds: [serverA.id], restrictGroupIds: [] }),
    );
    const serverOnly = await authenticateApiKey(header, NOW);
    expect(serverOnly.servers.map((s) => s.id)).toEqual([serverA.id]);
    expect(serverOnly.actor.claims.groups).toEqual([]);
  });

  it("keep a server listed through a group when the group list is empty", async () => {
    mocks.findUser.mockResolvedValue(
      owner({ userServers: [], groupMembers: [league("Member")] }),
    );
    mocks.findKey.mockResolvedValue(
      userToken({ restrictServerIds: [serverC.id], restrictGroupIds: [] }),
    );
    const { servers } = await authenticateApiKey(header, NOW);
    expect(servers.map((s) => s.id)).toEqual([serverC.id]);
  });

  it("treat a malformed allow-list as empty", () => {
    const claims = {
      id: "user-1",
      login: "owner",
      displayName: "Owner",
      admin: false,
      permissions: [],
      servers: [{ ...brief(serverA), role: "Admin" as const }],
      groups: [],
      adminGroups: [],
      projects: [],
    };
    const restricted = restrictClaims(claims, {
      serverIds: [],
      groupIds: null,
      projectIds: null,
    });
    expect(restricted.servers).toEqual([]);
  });

  it.each([
    ["the user was deleted", { user: { login: "owner", deletedAt: NOW } }],
    ["the user row is gone", { user: null }],
    ["it was revoked", { revokedAt: NOW }],
    ["it expired", { expiresAt: new Date(Date.now() - 1000) }],
    ["it was deleted", { deletedAt: NOW }],
    ["it also names a server", { serverId: serverA.id }],
  ])("answer 401 when %s", async (_, overrides) => {
    mocks.findKey.mockResolvedValue(userToken(overrides));
    const res = await kick(serverA.id);
    expect(res.status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
  });

  it("answer 401 when the login no longer resolves to the user", async () => {
    mocks.findUser.mockResolvedValue(null);
    expect((await kick(serverA.id)).status).toBe(401);
  });

  it("share a per-user rate limit across tokens", async () => {
    await kick(serverA.id);
    const keys = mocks.takeToken.mock.calls.map(([arg]) => arg.key);
    expect(keys).toEqual(["api-key:token-1", "api-user:user-1"]);

    mocks.takeToken.mockImplementation(async ({ key }: { key: string }) =>
      key.startsWith("api-user:")
        ? { allowed: false, retryAfterMs: 1000 }
        : { allowed: true, retryAfterMs: 0 },
    );
    expect((await kick(serverA.id)).status).toBe(429);
  });
});

describe("server keys next to user tokens", () => {
  it("keep their own bucket and confinement", async () => {
    mocks.findKey.mockResolvedValue(
      userToken({
        userId: null,
        user: null,
        serverId: serverA.id,
        server: { ...serverA, deletedAt: null },
        createdBy: { login: "owner" },
      }),
    );
    const principal = await authenticateApiKey(header, NOW);
    expect(principal.target).toEqual({ type: "server", serverId: serverA.id });
    expect(principal.actor.claims.admin).toBe(false);
    expect(principal.actor.displayName).toBe("Script (API key)");

    mocks.takeToken.mockClear();
    expect((await kick(serverA.id)).status).toBe(204);
    expect(mocks.takeToken.mock.calls.map(([arg]) => arg.key)).toEqual([
      "api-key:token-1",
    ]);
    expect((await kick(serverB.id)).status).toBe(403);
  });
});
