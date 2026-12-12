import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  audit: vi.fn(),
  publish: vi.fn(),
  db: {} as Record<string, Row[]>,
}));

// Tiny in-memory tables: enough of Prisma's where/select for these queries
function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (key === "OR") return (value as Row[]).some((w) => matches(row, w));
    if (key === "group" || key === "server")
      return matches(row[key] ?? {}, value as Row);
    if (value && typeof value === "object" && !(value instanceof Date)) {
      const v = value as Row;
      if ("not" in v) return row[key] !== v.not;
      if ("contains" in v)
        return String(row[key])
          .toLowerCase()
          .includes(v.contains.toLowerCase());
    }
    return (row[key] ?? null) === value;
  });
}
function withRelations(name: string, row: Row): Row {
  const d = mocks.db;
  if (name === "groupBans") {
    const by = d.users.find((u) => u.id === row.bannedById);
    return {
      ...row,
      group: d.groups.find((g) => g.id === row.groupId),
      bannedBy: by
        ? { id: by.id, login: by.login, nickName: by.nickName }
        : null,
    };
  }
  return row;
}
function table(name: string) {
  const find = (where: Row = {}) =>
    mocks.db[name].filter((row) => matches(withRelations(name, row), where));
  return {
    findMany: async ({ where, skip = 0, take }: Row) =>
      find(where)
        .slice(skip, take === undefined ? undefined : skip + take)
        .map((r) => withRelations(name, r)),
    findFirst: async ({ where }: Row) => {
      const row = find(where)[0];
      return row ? withRelations(name, row) : null;
    },
    findUnique: async ({ where }: Row) => {
      const row = find(where)[0];
      return row ? withRelations(name, row) : null;
    },
    count: async ({ where }: Row) => find(where).length,
    update: async ({ where, data }: Row) => {
      const row = find(where)[0];
      Object.assign(row, data);
      return withRelations(name, row);
    },
    upsert: async ({ where, create, update }: Row) => {
      const { login } = where.groupId_login;
      const row = mocks.db[name].find(
        (r) => r.groupId === where.groupId_login.groupId && r.login === login,
      );
      if (row) {
        Object.assign(row, update);
        return withRelations(name, row);
      }
      const made = {
        id: `ban-${mocks.db[name].length + 1}`,
        createdAt: new Date(0),
        ...create,
      };
      mocks.db[name].push(made);
      return withRelations(name, made);
    },
    delete: async ({ where }: Row) => {
      const row = find(where)[0];
      mocks.db[name] = mocks.db[name].filter((r) => r !== row);
      return row;
    },
  };
}
const client = Object.fromEntries(
  ["groups", "groupBans", "groupServers", "users", "auditLogs"].map((n) => [
    n,
    table(n),
  ]),
);

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(), withAuth: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/ratelimiter", () => ({
  takeRateLimitToken: async () => ({ allowed: true, retryAfterMs: 0 }),
}));
vi.mock("@/lib/gbx-service", () => ({ publishServerEvent: mocks.publish }));
vi.mock("@/lib/api-keys/authenticate", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  authenticateApiKey: mocks.authenticate,
}));
vi.mock("@/lib/dbclient", () => ({ getClient: () => client }));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: async (...args: unknown[]) => mocks.audit(...args),
  withAudit: async (
    write: (tx: unknown) => Promise<unknown>,
    audit: (result: unknown) => unknown[],
  ) => {
    // Like a transaction: a failed write leaves the tables as they were
    const snapshot = Object.fromEntries(
      Object.entries(mocks.db).map(([k, v]) => [k, v.map((r) => ({ ...r }))]),
    );
    try {
      const result = await write(client);
      mocks.audit(...audit(result));
      return result;
    } catch (error) {
      mocks.db = snapshot;
      throw error;
    }
  },
}));

import * as userRoute from "@/app/api/v1/admin/users/[userId]/route";
import * as usersRoute from "@/app/api/v1/admin/users/route";
import * as banRoute from "@/app/api/v1/groups/[groupId]/bans/[banId]/route";
import * as bansRoute from "@/app/api/v1/groups/[groupId]/bans/route";
import type { ApiKeyScope } from "@tmcontrolpanel/shared";
import { sessionClaimsSchema } from "@tmcontrolpanel/shared";
import { ctx, req } from "./helpers/public-api";

const ALL: ApiKeyScope[] = ["bans:read", "bans:write", "admin:users"];
const LOGIN = "a".repeat(22);
const OTHER = "b".repeat(22);

type Claims = Parameters<typeof sessionClaimsSchema.parse>[0];

function principal(target: Row, claims: Claims, scopes: ApiKeyScope[] = ALL) {
  return {
    keyId: "key-1",
    name: "Bot",
    scopes,
    target,
    servers: [],
    actor: {
      userId: (claims as Row).id,
      login: "me",
      displayName: "Me",
      claims: sessionClaimsSchema.parse(claims),
      apiKeyId: "key-1",
    },
  };
}
const user = { type: "user", userId: "u-me" };
const inGroup = (role: "Admin" | "Moderator" | "Member", id = "g1") =>
  principal(user, {
    id: "u-me",
    admin: false,
    groups: [{ id, name: "League", role, servers: [] }],
  });
const panelAdmin = (extra: Row = {}) =>
  principal(user, { id: "u-me", admin: true, ...extra });
const manager = (permissions: string[]) =>
  principal(user, { id: "u-me", admin: false, permissions });

function seed() {
  const u = (id: string, login: string, extra: Row = {}) => ({
    id,
    login,
    nickName: login,
    path: "secret-path",
    ubiUid: "ubi",
    hotkeys: { x: 1 },
    admin: false,
    authenticated: true,
    permissions: [],
    deletedAt: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...extra,
  });
  const g = (id: string) => ({ id, name: id, deletedAt: null });
  mocks.db = {
    users: [
      u("u-me", "me", { admin: true }),
      u("u-bob", "bob", { permissions: ["groups:view"] }),
      u("u-adm", "adm", { admin: true }),
      u("u-ghost", "ghost", { authenticated: false }),
      u("u-gone", "gone", { deletedAt: new Date() }),
    ],
    groups: [g("g1"), g("g2"), { ...g("g3"), deletedAt: new Date() }],
    groupServers: [{ groupId: "g1", serverId: "s1" }],
    groupBans: [
      {
        id: "b1",
        groupId: "g1",
        login: LOGIN,
        nickName: "Cheater",
        reason: "cheating",
        expiresAt: null,
        bannedById: "u-bob",
        createdAt: new Date(0),
      },
      {
        id: "b2",
        groupId: "g2",
        login: OTHER,
        nickName: "",
        reason: "",
        expiresAt: null,
        bannedById: null,
        createdAt: new Date(0),
      },
    ],
    auditLogs: [],
  };
}

const call = (
  route: Record<string, any>,
  verb: string,
  path: string,
  params: Record<string, string> = {},
  body?: unknown,
) => route[verb](req(path, { method: verb, body }), ctx(params));

beforeEach(() => {
  seed();
  mocks.audit.mockReset();
  mocks.publish.mockReset();
  mocks.authenticate.mockResolvedValue(inGroup("Moderator"));
});

describe("shared bans", () => {
  const g1 = { groupId: "g1" };

  it("lets group moderators list their group's bans only", async () => {
    const res = await call(bansRoute, "GET", "/groups/g1/bans", g1);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveLength(1);
    expect(body.data[0]).toMatchObject({
      id: "b1",
      login: LOGIN,
      bannedBy: { login: "bob" },
    });
    expect(body.pagination).toEqual({ page: 1, pageSize: 20, total: 1 });
    const other = await call(bansRoute, "GET", "/groups/g2/bans", {
      groupId: "g2",
    });
    expect(other.status).toBe(403);
  });

  it("filters by search text", async () => {
    mocks.authenticate.mockResolvedValue(panelAdmin());
    const none = await call(bansRoute, "GET", "/groups/g1/bans?q=zzz", g1);
    expect((await none.json()).data).toEqual([]);
    const hit = await call(bansRoute, "GET", "/groups/g1/bans?q=CHEAT", g1);
    expect((await hit.json()).data).toHaveLength(1);
  });

  it("shows panel admins any group and 404s a deleted one", async () => {
    mocks.authenticate.mockResolvedValue(panelAdmin());
    const res = await call(bansRoute, "GET", "/groups/g2/bans", {
      groupId: "g2",
    });
    expect((await res.json()).data[0].id).toBe("b2");
    const gone = await call(bansRoute, "GET", "/groups/g3/bans", {
      groupId: "g3",
    });
    expect(gone.status).toBe(404);
  });

  it("denies plain members and users without a role", async () => {
    mocks.authenticate.mockResolvedValue(inGroup("Member"));
    expect((await call(bansRoute, "GET", "/groups/g1/bans", g1)).status).toBe(
      403,
    );
    mocks.authenticate.mockResolvedValue(manager(["groups:edit"]));
    expect(
      (await call(bansRoute, "POST", "/groups/g1/bans", g1, { login: LOGIN }))
        .status,
    ).toBe(403);
  });

  it("needs the matching scope", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(user, { id: "u-me", admin: true }, ["bans:read"]),
    );
    const res = await call(bansRoute, "POST", "/groups/g1/bans", g1, {
      login: OTHER,
    });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("MissingScope");
    expect(mocks.db.groupBans).toHaveLength(2);
  });

  it("keeps server keys out and a group key on its own group", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(
        { type: "server", serverId: "s1" },
        { id: "u-me", admin: true },
      ),
    );
    expect((await call(bansRoute, "GET", "/groups/g1/bans", g1)).status).toBe(
      403,
    );
    mocks.authenticate.mockResolvedValue(
      principal({ type: "group", groupId: "g1" }, { id: "u-me", admin: true }),
    );
    expect(
      (await call(bansRoute, "GET", "/groups/g2/bans", { groupId: "g2" }))
        .status,
    ).toBe(403);
    expect((await call(bansRoute, "GET", "/groups/g1/bans", g1)).status).toBe(
      200,
    );
  });

  it("adds a ban, audits it and notifies the group's servers", async () => {
    const res = await call(bansRoute, "POST", "/groups/g1/bans", g1, {
      login: OTHER,
      reason: "toxic",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    expect(res.status).toBe(201);
    expect((await res.json()).data).toMatchObject({
      login: OTHER,
      reason: "toxic",
      bannedBy: { id: "u-me" },
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      "u-me",
      "g1",
      "group.bans.add",
      expect.objectContaining({ login: OTHER }),
    );
    expect(mocks.publish).toHaveBeenCalledWith({
      type: "server.bans.updated",
      serverId: "s1",
    });
  });

  it("replaces the reason when banning again and rejects bad input", async () => {
    await call(bansRoute, "POST", "/groups/g1/bans", g1, {
      login: LOGIN,
      reason: "again",
    });
    expect(mocks.db.groupBans.filter((b) => b.groupId === "g1")).toHaveLength(
      1,
    );
    expect(mocks.db.groupBans[0].reason).toBe("again");
    const bad = await call(bansRoute, "POST", "/groups/g1/bans", g1, {
      login: "short",
    });
    expect(bad.status).toBe(400);
    const past = await call(bansRoute, "POST", "/groups/g1/bans", g1, {
      login: OTHER,
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    expect(past.status).toBe(400);
  });

  it("removes a ban of this group and 404s one of another group", async () => {
    const foreign = await call(banRoute, "DELETE", "/groups/g1/bans/b2", {
      groupId: "g1",
      banId: "b2",
    });
    expect(foreign.status).toBe(404);
    expect(mocks.db.groupBans).toHaveLength(2);
    const ok = await call(banRoute, "DELETE", "/groups/g1/bans/b1", {
      groupId: "g1",
      banId: "b1",
    });
    expect(ok.status).toBe(204);
    expect(mocks.db.groupBans.map((b) => b.id)).toEqual(["b2"]);
    expect(mocks.audit).toHaveBeenCalledWith(
      "u-me",
      "g1",
      "group.bans.remove",
      { login: LOGIN },
    );
  });
});

describe("panel users", () => {
  const bob = { userId: "u-bob" };

  it("is for personal tokens only", async () => {
    for (const target of [
      { type: "server", serverId: "s1" },
      { type: "group", groupId: "g1" },
    ]) {
      mocks.authenticate.mockResolvedValue(
        principal(target, { id: "u-me", admin: true }),
      );
      expect((await call(usersRoute, "GET", "/admin/users")).status).toBe(403);
      expect(
        (
          await call(
            userRoute,
            "DELETE",
            "/admin/users/u-bob?confirm=true",
            bob,
          )
        ).status,
      ).toBe(403);
    }
    expect(mocks.db.users[1].deletedAt).toBeNull();
  });

  it("needs the admin:users scope", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(user, { id: "u-me", admin: true }, ["bans:read"]),
    );
    const res = await call(usersRoute, "GET", "/admin/users");
    expect((await res.json()).error.code).toBe("MissingScope");
  });

  it("needs the live panel permission for each operation", async () => {
    mocks.authenticate.mockResolvedValue(manager([]));
    expect((await call(usersRoute, "GET", "/admin/users")).status).toBe(403);
    mocks.authenticate.mockResolvedValue(manager(["users:view"]));
    expect((await call(usersRoute, "GET", "/admin/users")).status).toBe(200);
    expect(
      (
        await call(userRoute, "PATCH", "/admin/users/u-bob", bob, {
          permissions: [],
        })
      ).status,
    ).toBe(403);
  });

  it("lists and searches users without sensitive fields", async () => {
    mocks.authenticate.mockResolvedValue(panelAdmin());
    const res = await call(usersRoute, "GET", "/admin/users");
    const body = await res.json();
    expect(body.data.map((x: Row) => x.id)).toEqual(["u-me", "u-bob", "u-adm"]);
    expect(Object.keys(body.data[0]).sort()).toEqual(
      [
        "admin",
        "authenticated",
        "createdAt",
        "id",
        "login",
        "nickName",
        "permissions",
        "updatedAt",
      ].sort(),
    );
    const q = await call(usersRoute, "GET", "/admin/users?q=BO");
    expect((await q.json()).data.map((x: Row) => x.id)).toEqual(["u-bob"]);
  });

  it("gets a user and 404s deleted or unknown ones", async () => {
    mocks.authenticate.mockResolvedValue(panelAdmin());
    const res = await call(userRoute, "GET", "/admin/users/u-bob", bob);
    expect((await res.json()).data.permissions).toEqual(["groups:view"]);
    for (const userId of ["u-gone", "nope"]) {
      expect(
        (await call(userRoute, "GET", `/admin/users/${userId}`, { userId }))
          .status,
      ).toBe(404);
    }
  });

  it("changes permissions and audits it", async () => {
    mocks.authenticate.mockResolvedValue(panelAdmin());
    const res = await call(userRoute, "PATCH", "/admin/users/u-bob", bob, {
      permissions: ["servers:view", "servers:view"],
    });
    expect(res.status).toBe(200);
    expect((await res.json()).data.permissions).toEqual(["servers:view"]);
    expect(mocks.audit).toHaveBeenCalledWith("u-me", "u-bob", "user.edit", {
      admin: false,
      permissions: ["servers:view"],
    });
  });

  it("rejects unknown permissions", async () => {
    mocks.authenticate.mockResolvedValue(panelAdmin());
    const res = await call(userRoute, "PATCH", "/admin/users/u-bob", bob, {
      permissions: ["everything:all"],
    });
    expect(res.status).toBe(400);
    expect(mocks.db.users[1].permissions).toEqual(["groups:view"]);
  });

  it("grants admin only to panel admins", async () => {
    mocks.authenticate.mockResolvedValue(manager(["users:edit"]));
    const denied = await call(userRoute, "PATCH", "/admin/users/u-bob", bob, {
      admin: true,
    });
    expect(denied.status).toBe(403);
    expect(mocks.db.users[1].admin).toBe(false);
    mocks.authenticate.mockResolvedValue(panelAdmin());
    const ok = await call(userRoute, "PATCH", "/admin/users/u-bob", bob, {
      admin: true,
    });
    expect((await ok.json()).data.admin).toBe(true);
  });

  it("lets delegated managers grant only permissions they hold", async () => {
    mocks.authenticate.mockResolvedValue(
      manager(["users:edit", "servers:view"]),
    );
    const own = await call(userRoute, "PATCH", "/admin/users/u-bob", bob, {
      permissions: ["groups:view", "servers:view"],
    });
    expect(own.status).toBe(200);
    const more = await call(userRoute, "PATCH", "/admin/users/u-bob", bob, {
      permissions: ["groups:view", "servers:view", "roles:edit"],
    });
    expect(more.status).toBe(403);
  });

  it("never lets someone change their own admin status", async () => {
    mocks.authenticate.mockResolvedValue(panelAdmin());
    const res = await call(
      userRoute,
      "PATCH",
      "/admin/users/u-me",
      {
        userId: "u-me",
      },
      { admin: false },
    );
    expect(res.status).toBe(403);
    expect(mocks.db.users[0].admin).toBe(true);
  });

  it("keeps the last panel admin", async () => {
    mocks.db.users[2].admin = false;
    mocks.authenticate.mockResolvedValue(
      manager(["users:edit", "users:delete"]),
    );
    // Another admin exists only in the claims of this caller; the database has one left
    mocks.authenticate.mockResolvedValue(
      principal(
        { type: "user", userId: "u-bob" },
        { id: "u-bob", admin: true },
      ),
    );
    const demote = await call(
      userRoute,
      "PATCH",
      "/admin/users/u-me",
      {
        userId: "u-me",
      },
      { admin: false },
    );
    expect(demote.status).toBe(409);
    expect((await demote.json()).error.code).toBe("LastAdmin");
    const remove = await call(
      userRoute,
      "DELETE",
      "/admin/users/u-me?confirm=true",
      { userId: "u-me" },
    );
    expect(remove.status).toBe(409);
    expect(mocks.db.users[0].admin).toBe(true);
    expect(mocks.db.users[0].deletedAt).toBeNull();
  });

  it("soft-deletes a user, audits it and needs confirmation", async () => {
    mocks.authenticate.mockResolvedValue(panelAdmin());
    expect(
      (await call(userRoute, "DELETE", "/admin/users/u-bob", bob)).status,
    ).toBe(400);
    const res = await call(
      userRoute,
      "DELETE",
      "/admin/users/u-bob?confirm=true",
      bob,
    );
    expect(res.status).toBe(204);
    expect(mocks.db.users[1]).toMatchObject({
      admin: false,
      authenticated: false,
      permissions: [],
    });
    expect(mocks.db.users[1].deletedAt).toBeInstanceOf(Date);
    expect(mocks.audit).toHaveBeenCalledWith("u-me", "u-bob", "user.delete");
  });

  it("refuses to delete yourself or, for managers, an admin", async () => {
    mocks.authenticate.mockResolvedValue(panelAdmin());
    const self = await call(
      userRoute,
      "DELETE",
      "/admin/users/u-me?confirm=true",
      { userId: "u-me" },
    );
    expect(self.status).toBe(403);
    expect(mocks.db.users[0].deletedAt).toBeNull();
    mocks.authenticate.mockResolvedValue(manager(["users:delete"]));
    const admin = await call(
      userRoute,
      "DELETE",
      "/admin/users/u-adm?confirm=true",
      { userId: "u-adm" },
    );
    expect(admin.status).toBe(403);
    expect(mocks.db.users[2].deletedAt).toBeNull();
  });
});
