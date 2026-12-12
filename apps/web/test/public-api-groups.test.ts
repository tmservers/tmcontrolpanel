import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  audit: vi.fn(),
  publishTheme: vi.fn(),
  db: {} as Record<string, Row[]>,
}));

// Tiny in-memory tables: enough of Prisma's where/select for these queries
const tableOf = (name: string) => mocks.db[name];
function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (key === "user") return matches(row.user ?? {}, value as Row);
    if (key === "server") return matches(row.server ?? {}, value as Row);
    if (value && typeof value === "object" && !(value instanceof Date)) {
      const v = value as Row;
      if ("in" in v) return v.in.includes(row[key]);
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
  if (name === "groups") {
    return {
      ...row,
      _count: {
        groupMembers: d.groupMember.filter((m) => m.groupId === row.id).length,
      },
      groupServers: d.groupServers
        .filter((gs) => gs.groupId === row.id)
        .map((gs) => ({ server: d.servers.find((s) => s.id === gs.serverId) })),
    };
  }
  if (name === "groupMember" || name === "userServers")
    return { ...row, user: d.users.find((u) => u.id === row.userId) };
  return row;
}
function key(name: string, where: Row): Row {
  const composite = Object.values(where)[0] as Row;
  return name === "groupMember" || name === "userServers" ? composite : where;
}
function table(name: string) {
  const find = (where: Row = {}) =>
    tableOf(name).filter((row) => matches(withRelations(name, row), where));
  return {
    findMany: async ({ where, take }: Row) =>
      find(where)
        .slice(0, take)
        .map((r) => withRelations(name, r)),
    findFirst: async ({ where }: Row) => {
      const row = find(where)[0];
      return row ? withRelations(name, row) : null;
    },
    findUnique: async ({ where }: Row) => {
      const row = find(key(name, where))[0];
      return row ? withRelations(name, row) : null;
    },
    count: async ({ where }: Row) => find(where).length,
    create: async ({ data }: Row) => {
      const row = {
        id: `${name}-${tableOf(name).length + 1}`,
        deletedAt: null,
        createdAt: new Date(0),
        updatedAt: new Date(0),
        ...data,
      };
      delete row.groupServers;
      delete row.groupMembers;
      tableOf(name).push(row);
      if (name === "groups") {
        for (const gs of data.groupServers?.create ?? [])
          mocks.db.groupServers.push({ groupId: row.id, ...gs });
        for (const m of data.groupMembers?.create ?? [])
          mocks.db.groupMember.push({ groupId: row.id, ...m });
      }
      return withRelations(name, row);
    },
    update: async ({ where, data }: Row) => {
      const row = find(key(name, where))[0];
      for (const [k, v] of Object.entries(data))
        if (v !== undefined) row[k] = v;
      return row;
    },
    delete: async ({ where }: Row) => {
      const row = find(key(name, where))[0];
      mocks.db[name] = tableOf(name).filter((r) => r !== row);
      return row;
    },
    deleteMany: async ({ where }: Row) => {
      const hit = find(where);
      mocks.db[name] = tableOf(name).filter((r) => !hit.includes(r));
      return { count: hit.length };
    },
  };
}
const client = Object.fromEntries(
  [
    "groups",
    "groupMember",
    "groupServers",
    "users",
    "servers",
    "userServers",
  ].map((n) => [n, table(n)]),
);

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
vi.mock("@/lib/dbclient", () => ({ getClient: () => client }));
vi.mock("@/actions/database/server-only/themes", () => ({
  publishThemeChange: mocks.publishTheme,
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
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

import * as memberRoute from "@/app/api/v1/groups/[groupId]/members/[userId]/route";
import * as membersRoute from "@/app/api/v1/groups/[groupId]/members/route";
import * as groupRoute from "@/app/api/v1/groups/[groupId]/route";
import * as groupServerRoute from "@/app/api/v1/groups/[groupId]/servers/[serverId]/route";
import * as groupsRoute from "@/app/api/v1/groups/route";
import * as serverMemberRoute from "@/app/api/v1/servers/[serverId]/members/[userId]/route";
import * as serverMembersRoute from "@/app/api/v1/servers/[serverId]/members/route";
import type { ApiKeyScope } from "@tmcontrolpanel/shared";
import { sessionClaimsSchema } from "@tmcontrolpanel/shared";
import { ctx, req } from "./helpers/public-api";

const ALL: ApiKeyScope[] = [
  "groups:read",
  "groups:write",
  "members:read",
  "members:write",
];

type Claims = Parameters<typeof sessionClaimsSchema.parse>[0];

function principal(target: Row, claims: Claims, scopes: ApiKeyScope[] = ALL) {
  const parsed = sessionClaimsSchema.parse(claims);
  // What the router's reach check sees: direct servers and those of the claims' groups
  const servers = [
    ...parsed.servers,
    ...parsed.groups.flatMap((g) => g.servers),
  ].map(({ id, name }) => ({ id, name, description: "" }));
  return {
    keyId: "key-1",
    name: "Bot",
    scopes,
    target,
    servers,
    actor: {
      userId: "u-me",
      login: "me",
      displayName: "Me",
      claims: parsed,
      apiKeyId: "key-1",
    },
  };
}

const user = { type: "user", userId: "u-me" };
const league = {
  id: "g1",
  name: "League",
  role: "Admin" as const,
  servers: [{ id: "s1", name: "One" }],
};
const as = (role: "Admin" | "Moderator" | "Member", extra: Row = {}) =>
  principal(user, {
    id: "u-me",
    admin: false,
    groups: [{ ...league, role }],
    ...extra,
  });
const panelAdmin = () => principal(user, { id: "u-me", admin: true });

function seed() {
  const member = (userId: string, groupId: string, role: string) => ({
    userId,
    groupId,
    role,
  });
  mocks.db = {
    users: [
      { id: "u-me", login: "me", nickName: "Me", deletedAt: null },
      { id: "u-bob", login: "bob", nickName: "Bob", deletedAt: null },
      { id: "u-gone", login: "gone", nickName: "Gone", deletedAt: new Date() },
    ],
    servers: [
      { id: "s1", name: "One", deletedAt: null },
      { id: "s2", name: "Two", deletedAt: null },
    ],
    groups: [
      {
        id: "g1",
        name: "League",
        description: "",
        public: false,
        shareRecords: false,
        theme: null,
        deletedAt: null,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      },
      {
        id: "g2",
        name: "Other",
        description: "",
        public: false,
        shareRecords: false,
        theme: null,
        deletedAt: null,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      },
    ],
    groupServers: [{ groupId: "g1", serverId: "s1" }],
    groupMember: [
      member("u-me", "g1", "Admin"),
      member("u-bob", "g1", "Member"),
      member("u-bob", "g2", "Admin"),
    ],
    userServers: [{ userId: "u-bob", serverId: "s1", role: "Member" }],
  };
}

const call = (
  route: Record<string, any>,
  verb: string,
  path: string,
  params: Record<string, string> = {},
  body?: unknown,
) => route[verb](req(path, { method: verb, body }), ctx(params));
const roleOf = (userId: string, groupId = "g1") =>
  mocks.db.groupMember.find((m) => m.userId === userId && m.groupId === groupId)
    ?.role;

beforeEach(() => {
  seed();
  mocks.audit.mockReset();
  mocks.publishTheme.mockReset();
  mocks.authenticate.mockResolvedValue(as("Admin"));
});

describe("scopes and key types", () => {
  it("needs the matching scope", async () => {
    mocks.authenticate.mockResolvedValue(
      as("Admin") &&
        principal(user, { id: "u-me", admin: true }, ["groups:read"]),
    );
    expect((await call(groupsRoute, "GET", "/groups")).status).toBe(200);
    let res = await call(membersRoute, "GET", "/groups/g1/members", {
      groupId: "g1",
    });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("MissingScope");
    res = await call(
      groupRoute,
      "PATCH",
      "/groups/g1",
      { groupId: "g1" },
      { name: "X" },
    );
    expect(res.status).toBe(403);
    expect(mocks.db.groups[0].name).toBe("League");
  });

  it("keeps server keys out of groups and server members", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(
        { type: "server", serverId: "s1" },
        {
          id: "u-me",
          admin: false,
          servers: [{ id: "s1", name: "One", role: "Admin" }],
        },
      ),
    );
    expect((await call(groupsRoute, "GET", "/groups")).status).toBe(403);
    expect(
      (await call(groupRoute, "GET", "/groups/g1", { groupId: "g1" })).status,
    ).toBe(403);
    expect(
      (
        await call(serverMembersRoute, "GET", "/servers/s1/members", {
          serverId: "s1",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(serverMemberRoute, "DELETE", "/servers/s1/members/u-bob", {
          serverId: "s1",
          userId: "u-bob",
        })
      ).status,
    ).toBe(403);
    expect(mocks.db.userServers).toHaveLength(1);
  });

  it("limits a group key to its own group and no create or delete", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(
        { type: "group", groupId: "g1" },
        { id: "u-me", admin: false, groups: [league] },
      ),
    );
    const list = await (await call(groupsRoute, "GET", "/groups")).json();
    expect(list.data.map((g: Row) => g.id)).toEqual(["g1"]);
    expect(
      (await call(groupRoute, "GET", "/groups/g2", { groupId: "g2" })).status,
    ).toBe(403);
    expect(
      (await call(membersRoute, "GET", "/groups/g2/members", { groupId: "g2" }))
        .status,
    ).toBe(403);
    expect(
      (
        await call(groupRoute, "DELETE", "/groups/g1?confirm=true", {
          groupId: "g1",
        })
      ).status,
    ).toBe(403);
    expect(
      (await call(groupsRoute, "POST", "/groups", {}, { name: "New" })).status,
    ).toBe(403);
    expect(
      (
        await call(serverMembersRoute, "GET", "/servers/s1/members", {
          serverId: "s1",
        })
      ).status,
    ).toBe(403);
  });
});

describe("reading groups", () => {
  it("lists memberships with role and servers and searches by name", async () => {
    mocks.authenticate.mockResolvedValue(as("Member"));
    const res = await call(groupsRoute, "GET", "/groups?q=lea");
    const { data } = await res.json();
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({
      id: "g1",
      role: "Member",
      canAdminister: false,
      memberCount: 2,
      servers: [{ id: "s1", name: "One" }],
    });
    expect(
      (await (await call(groupsRoute, "GET", "/groups?q=zzz")).json()).data,
    ).toEqual([]);
  });

  it("shows panel admins every group and hides others from members", async () => {
    mocks.authenticate.mockResolvedValue(panelAdmin());
    const all = await (await call(groupsRoute, "GET", "/groups")).json();
    expect(all.data.map((g: Row) => [g.id, g.role, g.canAdminister])).toEqual([
      ["g1", null, true],
      ["g2", null, true],
    ]);
    mocks.authenticate.mockResolvedValue(as("Member"));
    expect(
      (await call(groupRoute, "GET", "/groups/g2", { groupId: "g2" })).status,
    ).toBe(404);
  });

  it("does not list a group a restricted token dropped", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(user, { id: "u-me", admin: false }),
    );
    expect(
      (await (await call(groupsRoute, "GET", "/groups")).json()).data,
    ).toEqual([]);
    expect(
      (await call(groupRoute, "GET", "/groups/g1", { groupId: "g1" })).status,
    ).toBe(404);
  });

  it("hides deleted groups", async () => {
    mocks.db.groups[0].deletedAt = new Date();
    expect(
      (await call(groupRoute, "GET", "/groups/g1", { groupId: "g1" })).status,
    ).toBe(404);
  });

  it("lets only moderators and admins list members", async () => {
    mocks.authenticate.mockResolvedValue(as("Member"));
    expect(
      (await call(membersRoute, "GET", "/groups/g1/members", { groupId: "g1" }))
        .status,
    ).toBe(403);
    mocks.authenticate.mockResolvedValue(as("Moderator"));
    const res = await call(membersRoute, "GET", "/groups/g1/members", {
      groupId: "g1",
    });
    expect((await res.json()).data.map((m: Row) => m.login).sort()).toEqual([
      "bob",
      "me",
    ]);
  });
});

describe("changing groups", () => {
  it("renames as group admin and audits it", async () => {
    const res = await call(
      groupRoute,
      "PATCH",
      "/groups/g1",
      { groupId: "g1" },
      { name: "Cup" },
    );
    expect(res.status).toBe(200);
    expect((await res.json()).data.name).toBe("Cup");
    expect(mocks.audit).toHaveBeenCalledWith("u-me", "g1", "group.edit", {
      name: "Cup",
    });
  });

  it("denies moderators and members, and admins of other groups", async () => {
    for (const role of ["Moderator", "Member"] as const) {
      mocks.authenticate.mockResolvedValue(as(role));
      expect(
        (
          await call(
            groupRoute,
            "PATCH",
            "/groups/g1",
            { groupId: "g1" },
            { name: "X" },
          )
        ).status,
      ).toBe(403);
    }
    mocks.authenticate.mockResolvedValue(as("Admin"));
    const res = await call(
      groupRoute,
      "PATCH",
      "/groups/g2",
      { groupId: "g2" },
      { name: "X" },
    );
    expect(res.status).toBe(403);
    expect(mocks.db.groups.map((g) => g.name)).toEqual(["League", "Other"]);
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("needs the groups:create permission to create and makes the caller Admin", async () => {
    let res = await call(groupsRoute, "POST", "/groups", {}, { name: "New" });
    expect(res.status).toBe(403);
    mocks.authenticate.mockResolvedValue(
      principal(user, {
        id: "u-me",
        admin: false,
        permissions: ["groups:create", "servers:edit"],
      }),
    );
    res = await call(
      groupsRoute,
      "POST",
      "/groups",
      {},
      { name: "New", serverIds: ["s2"] },
    );
    expect(res.status).toBe(201);
    expect(mocks.db.groups).toHaveLength(3);
    expect(
      mocks.db.groupMember.find((m) => m.groupId === "groups-3"),
    ).toMatchObject({ userId: "u-me", role: "Admin" });
    expect(mocks.audit.mock.calls[0].slice(2, 3)).toEqual(["group.create"]);
  });

  it("refuses servers the caller does not administer when creating", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(user, {
        id: "u-me",
        admin: false,
        permissions: ["groups:create"],
      }),
    );
    const res = await call(
      groupsRoute,
      "POST",
      "/groups",
      {},
      { name: "New", serverIds: ["s2"] },
    );
    expect(res.status).toBe(403);
    expect(mocks.db.groups).toHaveLength(2);
  });

  it("deletes softly only with confirm=true", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(user, { id: "u-me", admin: false, groups: [league] }),
    );
    let res = await call(groupRoute, "DELETE", "/groups/g1", { groupId: "g1" });
    expect(res.status).toBe(400);
    res = await call(groupRoute, "DELETE", "/groups/g1?confirm=true", {
      groupId: "g1",
    });
    expect(res.status).toBe(204);
    expect(mocks.db.groups[0].deletedAt).toBeInstanceOf(Date);
    expect(mocks.audit).toHaveBeenCalledWith("u-me", "g1", "group.delete");
  });

  it("adds a server only when the caller administers it, and removes one", async () => {
    let res = await call(groupServerRoute, "PUT", "/groups/g1/servers/s2", {
      groupId: "g1",
      serverId: "s2",
    });
    expect(res.status).toBe(403);
    mocks.authenticate.mockResolvedValue(
      principal(user, {
        id: "u-me",
        admin: false,
        groups: [league],
        servers: [{ id: "s2", name: "Two", role: "Admin" }],
      }),
    );
    res = await call(groupServerRoute, "PUT", "/groups/g1/servers/s2", {
      groupId: "g1",
      serverId: "s2",
    });
    expect(res.status).toBe(204);
    expect(mocks.audit).toHaveBeenCalledWith(
      "u-me",
      "g1",
      "group.servers.add",
      { serverId: "s2" },
    );
    res = await call(groupServerRoute, "DELETE", "/groups/g1/servers/s2", {
      groupId: "g1",
      serverId: "s2",
    });
    expect(res.status).toBe(204);
    expect(mocks.db.groupServers).toHaveLength(1);
    res = await call(groupServerRoute, "DELETE", "/groups/g1/servers/s2", {
      groupId: "g1",
      serverId: "s2",
    });
    expect(res.status).toBe(404);
  });
});

describe("group members", () => {
  it("adds by login or user id and audits", async () => {
    mocks.db.groupMember = mocks.db.groupMember.filter(
      (m) => !(m.userId === "u-bob" && m.groupId === "g1"),
    );
    let res = await call(
      membersRoute,
      "POST",
      "/groups/g1/members",
      { groupId: "g1" },
      { login: "bob", role: "Moderator" },
    );
    expect(res.status).toBe(201);
    expect((await res.json()).data).toMatchObject({
      userId: "u-bob",
      role: "Moderator",
    });
    expect(roleOf("u-bob")).toBe("Moderator");
    expect(mocks.audit).toHaveBeenCalledWith(
      "u-me",
      "g1",
      "group.members.add",
      { userId: "u-bob", login: "bob", role: "Moderator" },
    );
    res = await call(
      membersRoute,
      "POST",
      "/groups/g1/members",
      { groupId: "g1" },
      { userId: "u-bob" },
    );
    expect(res.status).toBe(409);
  });

  it("rejects bad targets", async () => {
    const add = (body: unknown) =>
      call(membersRoute, "POST", "/groups/g1/members", { groupId: "g1" }, body);
    expect((await add({})).status).toBe(400);
    expect((await add({ userId: "u-bob", login: "bob" })).status).toBe(400);
    expect((await add({ login: "nobody" })).status).toBe(404);
    expect((await add({ login: "gone" })).status).toBe(404);
  });

  it("stops a moderator from granting admin or removing anyone", async () => {
    mocks.authenticate.mockResolvedValue(as("Moderator"));
    const patch = await call(
      memberRoute,
      "PATCH",
      "/groups/g1/members/u-bob",
      { groupId: "g1", userId: "u-bob" },
      { role: "Admin" },
    );
    expect(patch.status).toBe(403);
    const add = await call(
      membersRoute,
      "POST",
      "/groups/g1/members",
      { groupId: "g1" },
      { login: "bob", role: "Admin" },
    );
    expect(add.status).toBe(403);
    const del = await call(memberRoute, "DELETE", "/groups/g1/members/u-bob", {
      groupId: "g1",
      userId: "u-bob",
    });
    expect(del.status).toBe(403);
    expect(roleOf("u-bob")).toBe("Member");
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("changes roles but never demotes or removes the last admin", async () => {
    const params = { groupId: "g1", userId: "u-me" };
    let res = await call(
      memberRoute,
      "PATCH",
      "/groups/g1/members/u-me",
      params,
      { role: "Member" },
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("LastAdmin");
    res = await call(memberRoute, "DELETE", "/groups/g1/members/u-me", params);
    expect(res.status).toBe(409);
    expect(roleOf("u-me")).toBe("Admin");

    res = await call(
      memberRoute,
      "PATCH",
      "/groups/g1/members/u-bob",
      { groupId: "g1", userId: "u-bob" },
      { role: "Admin" },
    );
    expect(res.status).toBe(200);
    expect(mocks.audit).toHaveBeenCalledWith(
      "u-me",
      "g1",
      "group.members.role",
      { userId: "u-bob", from: "Member", to: "Admin" },
    );
    res = await call(memberRoute, "DELETE", "/groups/g1/members/u-me", params);
    expect(res.status).toBe(204);
    expect(roleOf("u-me")).toBeUndefined();
  });

  it("does not count a deleted admin as the other admin", async () => {
    mocks.db.groupMember.push({
      userId: "u-gone",
      groupId: "g1",
      role: "Admin",
    });
    const res = await call(memberRoute, "DELETE", "/groups/g1/members/u-me", {
      groupId: "g1",
      userId: "u-me",
    });
    expect(res.status).toBe(409);
  });

  it("answers 404 for non-members", async () => {
    const res = await call(memberRoute, "DELETE", "/groups/g1/members/u-nope", {
      groupId: "g1",
      userId: "u-nope",
    });
    expect(res.status).toBe(404);
  });
});

describe("server members", () => {
  const admin = () =>
    principal(user, {
      id: "u-me",
      admin: false,
      servers: [{ id: "s1", name: "One", role: "Admin" }],
    });

  it("lets a direct server admin manage direct roles with audit entries", async () => {
    mocks.authenticate.mockResolvedValue(admin());
    const sp = { serverId: "s1" };
    let res = await call(
      serverMembersRoute,
      "POST",
      "/servers/s1/members",
      sp,
      { login: "me", role: "Admin" },
    );
    expect(res.status).toBe(201);
    res = await call(
      serverMemberRoute,
      "PATCH",
      "/servers/s1/members/u-bob",
      { ...sp, userId: "u-bob" },
      { role: "Moderator" },
    );
    expect(res.status).toBe(200);
    expect(mocks.db.userServers.find((m) => m.userId === "u-bob")?.role).toBe(
      "Moderator",
    );
    res = await call(serverMemberRoute, "DELETE", "/servers/s1/members/u-bob", {
      ...sp,
      userId: "u-bob",
    });
    expect(res.status).toBe(204);
    expect(mocks.audit.mock.calls.map((c) => c[2])).toEqual([
      "server.members.add",
      "server.members.role",
      "server.members.remove",
    ]);
    res = await call(serverMembersRoute, "GET", "/servers/s1/members", sp);
    expect((await res.json()).data.map((m: Row) => m.login)).toEqual(["me"]);
  });

  it("denies moderators and admins of other servers", async () => {
    mocks.authenticate.mockResolvedValue(
      principal(user, {
        id: "u-me",
        admin: false,
        servers: [
          { id: "s1", name: "One", role: "Moderator" },
          { id: "s2", name: "Two", role: "Admin" },
        ],
      }),
    );
    const sp = { serverId: "s1" };
    expect(
      (await call(serverMembersRoute, "GET", "/servers/s1/members", sp)).status,
    ).toBe(403);
    expect(
      (
        await call(
          serverMemberRoute,
          "PATCH",
          "/servers/s1/members/u-bob",
          { ...sp, userId: "u-bob" },
          { role: "Admin" },
        )
      ).status,
    ).toBe(403);
    expect(mocks.db.userServers[0].role).toBe("Member");
  });
});
