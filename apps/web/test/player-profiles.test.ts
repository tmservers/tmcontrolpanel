import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: {} as any,
  serversFindMany: vi.fn(),
  deletedServersFindMany: vi.fn(),
  sessionsFindMany: vi.fn(),
  usersFindUnique: vi.fn(),
  recordsCount: vi.fn(),
  recordsFindMany: vi.fn(),
  matchesCount: vi.fn(),
  groupsFindMany: vi.fn(),
  auditLogsFindMany: vi.fn(),
  groupBansFindMany: vi.fn(),
  chatMessagesFindMany: vi.fn(),
  chatMessagesCount: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ withAuth: async () => mocks.session }));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    _roles: string[],
    action: (session: any) => any,
  ) => {
    try {
      return { data: await action(mocks.session) };
    } catch (error) {
      return {
        data: undefined,
        error: error instanceof Error ? error.message : String(error),
        code: error instanceof Error ? error.name : undefined,
      };
    }
  },
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    // The deleted-server lookup gets its own mock so live-server tests stay unaffected
    servers: {
      findMany: (args: any) =>
        args.where.deletedAt === null
          ? mocks.serversFindMany(args)
          : mocks.deletedServersFindMany(args),
    },
    playerSessions: { findMany: mocks.sessionsFindMany },
    users: { findUnique: mocks.usersFindUnique },
    records: { count: mocks.recordsCount, findMany: mocks.recordsFindMany },
    matches: { count: mocks.matchesCount },
    groups: { findMany: mocks.groupsFindMany },
    auditLogs: { findMany: mocks.auditLogsFindMany },
    groupBans: { findMany: mocks.groupBansFindMany },
    chatMessages: {
      findMany: mocks.chatMessagesFindMany,
      count: mocks.chatMessagesCount,
    },
  }),
}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));

import {
  accessibleServerIds,
  moderatedGroupIds,
  moderatedServerIds,
} from "@/lib/server-access";
import {
  getPlayerChatPaginated,
  getPlayerProfile,
  getPlayerRecordsPaginated,
  parseLogin,
} from "@/services/database/player-profiles";

const session = (user: any) => ({ user });
const accessibleUser = () => ({
  id: "viewer",
  admin: false,
  servers: [{ id: "direct", role: "Member" }],
  groups: [
    { id: "group-member", role: "Member", servers: [{ id: "grouped" }] },
  ],
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  mocks.session = session(accessibleUser());
  mocks.serversFindMany.mockResolvedValue([
    { id: "direct", name: "Direct" },
    { id: "grouped", name: "Grouped" },
  ]);
  mocks.deletedServersFindMany.mockResolvedValue([]);
  mocks.sessionsFindMany.mockResolvedValue([]);
  mocks.usersFindUnique.mockResolvedValue({ nickName: "Stored" });
  mocks.recordsCount.mockResolvedValue(0);
  mocks.recordsFindMany.mockResolvedValue([]);
  mocks.matchesCount.mockResolvedValue(0);
  mocks.groupsFindMany.mockResolvedValue([]);
  mocks.auditLogsFindMany.mockResolvedValue([]);
  mocks.groupBansFindMany.mockResolvedValue([]);
  mocks.chatMessagesFindMany.mockResolvedValue([]);
  mocks.chatMessagesCount.mockResolvedValue(0);
});

describe("server access", () => {
  it("gives admins unrestricted access for all helpers", () => {
    const admin = session({ admin: true, servers: [], groups: [] });
    expect(accessibleServerIds(admin as any)).toBeNull();
    expect(moderatedServerIds(admin as any)).toBeNull();
    expect(moderatedGroupIds(admin as any)).toBeNull();
  });

  it("unions direct and group server access and limits moderation by role", () => {
    const user = session({
      admin: false,
      servers: [
        { id: "direct", role: "Moderator" },
        { id: "direct-admin", role: "Admin" },
        { id: "direct-member", role: "Member" },
      ],
      groups: [
        { id: "mod-group", role: "Moderator", servers: [{ id: "from-mod" }] },
        { id: "admin-group", role: "Admin", servers: [{ id: "from-admin" }] },
        {
          id: "member-group",
          role: "Member",
          servers: [{ id: "from-member" }],
        },
      ],
    });
    expect(accessibleServerIds(user as any)).toEqual([
      "direct",
      "direct-admin",
      "direct-member",
      "from-mod",
      "from-admin",
      "from-member",
    ]);
    expect(moderatedServerIds(user as any)).toEqual([
      "direct",
      "direct-admin",
      "from-mod",
      "from-admin",
    ]);
    expect(moderatedGroupIds(user as any)).toEqual([
      "mod-group",
      "admin-group",
    ]);
  });
});

it("keeps member-only profiles free of moderation and chat queries", async () => {
  const { data } = await getPlayerProfile("player");
  expect(data).toMatchObject({ moderation: null, canViewChat: false });
  expect(mocks.auditLogsFindMany).not.toHaveBeenCalled();
  expect(mocks.chatMessagesFindMany).not.toHaveBeenCalled();
  expect(mocks.groupBansFindMany).not.toHaveBeenCalled();
  expect(mocks.serversFindMany.mock.calls[0][0].where).toEqual({
    deletedAt: null,
    id: { in: ["direct", "grouped"] },
  });
  expect(mocks.sessionsFindMany.mock.calls[0][0].where.serverId).toEqual({
    in: ["direct", "grouped"],
  });
  expect(mocks.recordsCount.mock.calls[0][0].where.serverId).toEqual({
    in: ["direct", "grouped"],
  });
  // Record rows come from the paginated endpoint, not the profile
  expect(mocks.recordsFindMany).not.toHaveBeenCalled();
});

it("aggregates playtime and sorts servers and nicknames by recent activity", async () => {
  const now = new Date("2026-12-01T12:00:00Z");
  vi.useFakeTimers();
  vi.setSystemTime(now);
  mocks.serversFindMany.mockResolvedValue([
    { id: "one", name: "One" },
    { id: "two", name: "Two" },
  ]);
  mocks.session = session({
    ...accessibleUser(),
    servers: [{ id: "one", role: "Member" }],
    groups: [{ id: "two-group", role: "Member", servers: [{ id: "two" }] }],
  });
  mocks.sessionsFindMany.mockResolvedValue([
    {
      serverId: "one",
      nickName: "Older",
      connectedAt: new Date("2026-12-01T10:00:00Z"),
      lastSeenAt: new Date("2026-12-01T10:30:00Z"),
      endedAt: new Date("2026-12-01T10:30:00Z"),
    },
    {
      serverId: "one",
      nickName: "Newest",
      connectedAt: new Date("2026-12-01T11:00:00Z"),
      lastSeenAt: new Date("2026-12-01T11:55:00Z"),
      endedAt: null,
    },
    {
      serverId: "two",
      nickName: "Older",
      connectedAt: new Date("2026-12-01T08:00:00Z"),
      lastSeenAt: new Date("2026-12-01T08:10:00Z"),
      endedAt: null,
    },
  ]);

  const { data } = await getPlayerProfile("player");
  expect(data?.servers).toEqual([
    {
      serverId: "one",
      serverName: "One",
      playtimeMs: 5_100_000,
      sessions: 2,
      firstSeen: new Date("2026-12-01T10:00:00Z"),
      lastSeen: new Date("2026-12-01T11:55:00Z"),
      online: true,
      deleted: false,
    },
    {
      serverId: "two",
      serverName: "Two",
      playtimeMs: 600_000,
      sessions: 1,
      firstSeen: new Date("2026-12-01T08:00:00Z"),
      lastSeen: new Date("2026-12-01T08:10:00Z"),
      online: false,
      deleted: false,
    },
  ]);
  expect(data?.totalPlaytimeMs).toBe(5_700_000);
  expect(data?.nicknames).toEqual([
    {
      nickName: "Newest",
      firstSeen: new Date("2026-12-01T11:00:00Z"),
      lastSeen: new Date("2026-12-01T11:55:00Z"),
    },
    {
      nickName: "Older",
      firstSeen: new Date("2026-12-01T10:00:00Z"),
      lastSeen: new Date("2026-12-01T10:30:00Z"),
    },
  ]);
  expect(data?.nickName).toBe("Newest");
  vi.useRealTimers();
});

it("filters and maps moderation to scoped server and group names", async () => {
  const now = new Date("2026-12-01T12:00:00Z");
  mocks.session = session({
    id: "viewer",
    admin: false,
    servers: [
      { id: "mod-server", role: "Moderator" },
      { id: "member-server", role: "Member" },
    ],
    groups: [{ id: "mod-group", role: "Moderator", servers: [] }],
  });
  mocks.serversFindMany.mockResolvedValue([
    { id: "mod-server", name: "Moderated" },
    { id: "member-server", name: "Member only" },
  ]);
  mocks.groupsFindMany.mockResolvedValue([{ id: "mod-group", name: "Group" }]);
  mocks.auditLogsFindMany.mockImplementation(async ({ where }: any) => {
    if (where.action.in.includes("group.bans.add"))
      return [
        {
          id: "g1",
          action: "group.bans.add",
          targetId: "mod-group",
          details: { login: "player", reason: "group reason" },
          apiKeyId: "key",
          createdAt: new Date(now.getTime() - 1000),
          user: null,
        },
      ];
    return [
      {
        id: "old",
        action: "server.players.kick",
        targetId: "mod-server",
        details: "player",
        apiKeyId: null,
        createdAt: new Date(now.getTime() - 4000),
        user: null,
      },
      {
        id: "new",
        action: "server.players.banlist.add",
        targetId: "mod-server",
        details: { login: "player", reason: "server reason" },
        apiKeyId: "key",
        createdAt: new Date(now.getTime() - 2000),
        user: null,
      },
      {
        id: "other",
        action: "server.players.kick",
        targetId: "mod-server",
        details: "someone-else",
        apiKeyId: null,
        createdAt: now,
        user: null,
      },
      {
        id: "unknown",
        action: "server.players.kick",
        targetId: "unknown",
        details: "player",
        apiKeyId: null,
        createdAt: now,
        user: null,
      },
    ];
  });
  mocks.groupBansFindMany.mockResolvedValue([
    {
      groupId: "mod-group",
      reason: "ban reason",
      expiresAt: null,
      createdAt: now,
      group: { name: "Group" },
      bannedBy: { login: "moderator", nickName: "Mod" },
    },
  ]);

  const { data } = await getPlayerProfile("player");
  expect(data?.moderation?.entries.map((entry) => entry.id)).toEqual([
    "g1",
    "new",
    "old",
  ]);
  expect(data?.moderation?.entries).toMatchObject([
    {
      id: "g1",
      scope: "group",
      scopeName: "Group",
      reason: "group reason",
      viaApi: true,
    },
    {
      id: "new",
      scope: "server",
      scopeName: "Moderated",
      reason: "server reason",
      viaApi: true,
    },
    { id: "old", scope: "server", reason: null, viaApi: false },
  ]);
  expect(data?.moderation?.groupBans).toEqual([
    {
      groupId: "mod-group",
      groupName: "Group",
      reason: "ban reason",
      expiresAt: null,
      createdAt: now,
      bannedBy: { login: "moderator", nickName: "Mod" },
    },
  ]);
  expect(data?.canViewChat).toBe(true);
  // Chat is paged by its own endpoint, not loaded with the profile
  expect(mocks.chatMessagesFindMany).not.toHaveBeenCalled();
});

it("rejects malformed logins with ValidationError", async () => {
  for (const login of ["", "   ", "two words", "x".repeat(65)]) {
    expect(() => parseLogin(login)).toThrowError();
    const result = await getPlayerProfile(login);
    expect(result.code).toBe("ValidationError");
  }
});

describe("getPlayerRecordsPaginated", () => {
  const page = { pageIndex: 2, pageSize: 10 };

  it("pages records on visible servers and filters by map name", async () => {
    mocks.recordsCount.mockResolvedValue(21);
    mocks.recordsFindMany.mockResolvedValue([
      {
        id: "r1",
        time: 41234,
        round: null,
        points: null,
        createdAt: new Date("2026-12-01T10:00:00Z"),
        mapId: "m1",
        serverId: "direct",
        matchId: null,
        map: { name: "Map One", uid: "uid1" },
        match: null,
      },
    ]);

    const { data } = await getPlayerRecordsPaginated(
      page,
      { field: "time", order: "asc" },
      "One",
      "player",
    );

    const args = mocks.recordsFindMany.mock.calls[0][0];
    expect(args.where).toEqual({
      login: "player",
      deletedAt: null,
      serverId: { in: ["direct", "grouped"] },
      map: { name: { contains: "One" } },
    });
    expect(args.skip).toBe(20);
    expect(args.take).toBe(10);
    expect(args.orderBy).toEqual([{ time: "asc" }, { id: "asc" }]);
    expect(data).toEqual({
      totalCount: 21,
      data: [
        expect.objectContaining({
          id: "r1",
          mapName: "Map One",
          serverName: "Direct",
          mode: null,
        }),
      ],
    });
  });

  it("falls back to date order for fields it can't sort on", async () => {
    await getPlayerRecordsPaginated(
      page,
      { field: "mapName", order: "desc" },
      "",
      "player",
    );
    const args = mocks.recordsFindMany.mock.calls[0][0];
    expect(args.orderBy).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
    expect(args.where).not.toHaveProperty("map");
  });

  it("rejects a malformed login", async () => {
    const result = await getPlayerRecordsPaginated(
      page,
      { field: "createdAt", order: "desc" },
      "",
      "bad login",
    );
    expect(result.code).toBe("ValidationError");
    expect(mocks.recordsFindMany).not.toHaveBeenCalled();
  });
});

describe("deleted servers", () => {
  const recent = () => new Date(Date.now() - 60_000);
  // One clock read, so the session lasts exactly `hours`
  const playerSession = (serverId: string, hours: number) => {
    const lastSeenAt = recent();
    return {
      serverId,
      nickName: "Nick",
      connectedAt: new Date(lastSeenAt.getTime() - hours * 3_600_000),
      lastSeenAt,
      endedAt: null,
    };
  };

  it("keeps their playtime, flagged as deleted and never online", async () => {
    mocks.deletedServersFindMany.mockResolvedValue([
      { id: "old", name: "Old" },
    ]);
    mocks.sessionsFindMany.mockResolvedValue([
      playerSession("direct", 1),
      playerSession("old", 2),
    ]);

    const { data } = await getPlayerProfile("player");

    expect(mocks.sessionsFindMany.mock.calls[0][0].where.serverId).toEqual({
      in: ["direct", "grouped", "old"],
    });
    expect(data?.totalPlaytimeMs).toBe(3 * 3_600_000);
    expect(data?.servers.find((s) => s.serverId === "old")).toMatchObject({
      serverName: "Old",
      deleted: true,
      online: false,
    });
    expect(data?.servers.find((s) => s.serverId === "direct")).toMatchObject({
      deleted: false,
      online: true,
    });
    // Records and matches still only count live servers
    expect(mocks.recordsCount.mock.calls[0][0].where.serverId).toEqual({
      in: ["direct", "grouped"],
    });
  });

  it("limits them to former direct, group or public group access", async () => {
    await getPlayerProfile("player");

    expect(mocks.deletedServersFindMany.mock.calls[0][0].where).toEqual({
      deletedAt: { not: null },
      OR: [
        { userServers: { some: { userId: "viewer" } } },
        {
          groupServers: {
            some: {
              group: {
                deletedAt: null,
                OR: [
                  { public: true },
                  { groupMembers: { some: { userId: "viewer" } } },
                ],
              },
            },
          },
        },
      ],
    });
  });

  it("shows panel admins every deleted server", async () => {
    mocks.session = session({ ...accessibleUser(), admin: true });

    await getPlayerProfile("player");

    expect(mocks.deletedServersFindMany.mock.calls[0][0].where).toEqual({
      deletedAt: { not: null },
    });
  });
});

describe("getPlayerChatPaginated", () => {
  const page = { pageIndex: 1, pageSize: 20 };
  const newest = { field: "createdAt", order: "desc" as const };

  it("pages chat on moderated servers only and filters by message", async () => {
    mocks.session = session({
      id: "viewer",
      admin: false,
      servers: [
        { id: "mod-server", role: "Moderator" },
        { id: "member-server", role: "Member" },
      ],
      groups: [],
    });
    mocks.serversFindMany.mockResolvedValue([
      { id: "mod-server", name: "Moderated" },
      { id: "member-server", name: "Member only" },
    ]);
    const createdAt = new Date("2026-12-01T12:00:00Z");
    mocks.chatMessagesCount.mockResolvedValue(21);
    mocks.chatMessagesFindMany.mockResolvedValue([
      {
        id: "m1",
        serverId: "mod-server",
        nickName: "Nick",
        message: "gg",
        recipient: null,
        createdAt,
      },
    ]);

    const { data } = await getPlayerChatPaginated(page, newest, "gg", "player");

    const args = mocks.chatMessagesFindMany.mock.calls[0][0];
    expect(args.where).toEqual({
      login: "player",
      serverId: { in: ["mod-server"] },
      message: { contains: "gg" },
    });
    expect(args).toMatchObject({
      skip: 20,
      take: 20,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    expect(data).toEqual({
      totalCount: 21,
      data: [
        {
          id: "m1",
          serverId: "mod-server",
          serverName: "Moderated",
          nickName: "Nick",
          message: "gg",
          recipient: null,
          createdAt,
        },
      ],
    });
  });

  it("returns nothing without querying chat when the viewer moderates no server", async () => {
    const { data } = await getPlayerChatPaginated(page, newest, "", "player");
    expect(data).toEqual({ totalCount: 0, data: [] });
    expect(mocks.chatMessagesFindMany).not.toHaveBeenCalled();
    expect(mocks.chatMessagesCount).not.toHaveBeenCalled();
  });

  it("falls back to time order for other fields and rejects bad logins", async () => {
    mocks.session = session({ ...accessibleUser(), admin: true });
    await getPlayerChatPaginated(
      page,
      { field: "message", order: "asc" },
      "",
      "player",
    );
    expect(mocks.chatMessagesFindMany.mock.calls[0][0].orderBy).toEqual([
      { createdAt: "asc" },
      { id: "asc" },
    ]);

    const result = await getPlayerChatPaginated(page, newest, "", "two words");
    expect(result.code).toBe("ValidationError");
  });
});
