import { searchPlayers } from "@/services/database/player-profiles";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: {} as any,
  serversFindMany: vi.fn(),
  sessionsGroupBy: vi.fn(),
  sessionsFindMany: vi.fn(),
  usersFindMany: vi.fn(),
}));

vi.mock("server-only", () => ({}));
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
    servers: { findMany: mocks.serversFindMany },
    playerSessions: {
      groupBy: mocks.sessionsGroupBy,
      findMany: mocks.sessionsFindMany,
    },
    users: { findMany: mocks.usersFindMany },
  }),
}));

// Fake players (*fakeplayer1*) are left out of every search
const real = { NOT: { login: { startsWith: "*" } } };

const viewer = (admin = false) => ({
  user: {
    admin,
    servers: [
      { id: "one", role: "Member" },
      { id: "two", role: "Member" },
    ],
    groups: [],
  },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  mocks.session = viewer();
  mocks.serversFindMany.mockResolvedValue([
    { id: "one", name: "One" },
    { id: "two", name: "Two" },
  ]);
  mocks.sessionsGroupBy.mockResolvedValue([]);
  mocks.sessionsFindMany.mockResolvedValue([]);
  mocks.usersFindMany.mockResolvedValue([]);
});

describe("searchPlayers", () => {
  it("returns empty without querying sessions or users when no servers are accessible", async () => {
    mocks.session = { user: { admin: false, servers: [], groups: [] } };
    mocks.serversFindMany.mockResolvedValue([]);

    const { data } = await searchPlayers("abc");

    expect(data).toEqual([]);
    expect(mocks.sessionsGroupBy).not.toHaveBeenCalled();
    expect(mocks.sessionsFindMany).not.toHaveBeenCalled();
    expect(mocks.usersFindMany).not.toHaveBeenCalled();
  });

  it("lists recent sessions for an empty query without looking up users", async () => {
    await searchPlayers("");

    expect(mocks.sessionsGroupBy).toHaveBeenCalledWith({
      by: ["login"],
      where: { serverId: { in: ["one", "two"] }, AND: [{}, real] },
      _max: { lastSeenAt: true },
      orderBy: { _max: { lastSeenAt: "desc" } },
      take: 50,
    });
    expect(mocks.usersFindMany).not.toHaveBeenCalled();
  });

  it("returns empty for one character without querying sessions", async () => {
    const { data } = await searchPlayers("a");

    expect(data).toEqual([]);
    expect(mocks.sessionsGroupBy).not.toHaveBeenCalled();
    expect(mocks.sessionsFindMany).not.toHaveBeenCalled();
  });

  it("searches login and nickname and maps each login's newest session", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
    mocks.sessionsGroupBy.mockResolvedValue([
      {
        login: "player",
        _max: { lastSeenAt: new Date("2026-12-01T11:59:00Z") },
      },
    ]);
    mocks.sessionsFindMany.mockResolvedValue([
      {
        login: "player",
        nickName: "Newest",
        serverId: "two",
        lastSeenAt: new Date("2026-12-01T11:59:00Z"),
        endedAt: null,
      },
      {
        login: "player",
        nickName: "Older",
        serverId: "one",
        lastSeenAt: new Date("2026-12-01T11:40:00Z"),
        endedAt: null,
      },
    ]);

    const { data } = await searchPlayers("abc");

    expect(mocks.sessionsGroupBy.mock.calls[0][0].where).toEqual({
      serverId: { in: ["one", "two"] },
      AND: [
        {
          OR: [
            { login: { contains: "abc" } },
            { nickName: { contains: "abc" } },
          ],
        },
        real,
      ],
    });
    expect(data).toEqual([
      {
        login: "player",
        nickName: "Newest",
        lastSeen: new Date("2026-12-01T11:59:00Z"),
        lastServer: { id: "two", name: "Two" },
        online: true,
      },
    ]);
  });

  it("appends pre-tracking users and scopes them to visible servers for non-admins", async () => {
    mocks.sessionsGroupBy.mockResolvedValue([
      {
        login: "tracked",
        _max: { lastSeenAt: new Date("2026-12-01T11:00:00Z") },
      },
    ]);
    mocks.usersFindMany.mockResolvedValue([
      { login: "legacy", nickName: "Legacy name" },
    ]);

    const { data } = await searchPlayers("abc");

    expect(mocks.usersFindMany.mock.calls[0][0].where).toEqual({
      AND: [
        {
          OR: [
            { login: { contains: "abc" } },
            { nickName: { contains: "abc" } },
          ],
        },
        real,
        { login: { notIn: ["tracked"] } },
      ],
      records: { some: { serverId: { in: ["one", "two"] }, deletedAt: null } },
    });
    expect(data?.[1]).toEqual({
      login: "legacy",
      nickName: "Legacy name",
      lastSeen: null,
      lastServer: null,
      online: false,
    });
  });

  it("does not add a records visibility filter for admins", async () => {
    mocks.session = viewer(true);
    await searchPlayers("abc");

    expect(mocks.usersFindMany.mock.calls[0][0].where).not.toHaveProperty(
      "records",
    );
  });

  it("trims the query and caps it at 64 characters", async () => {
    const query = `  ${"x".repeat(70)}  `;
    await searchPlayers(query);

    expect(mocks.sessionsGroupBy.mock.calls[0][0].where.AND[0].OR).toEqual([
      { login: { contains: "x".repeat(64) } },
      { nickName: { contains: "x".repeat(64) } },
    ]);
    expect(mocks.usersFindMany.mock.calls[0][0].where.AND[0].OR[0]).toEqual({
      login: { contains: "x".repeat(64) },
    });
  });
});
