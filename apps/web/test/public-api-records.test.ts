import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  groupBy: vi.fn(),
  recordsFindMany: vi.fn(),
  usersFindMany: vi.fn(),
  serverFindFirst: vi.fn(),
  serversFindMany: vi.fn(),
  chatFindMany: vi.fn(),
  matchFindFirst: vi.fn(),
  searchTmxMaps: vi.fn(),
  searchTmxMappacks: vi.fn(),
  tags: vi.fn(),
  bucket: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/ratelimiter", () => ({
  takeRateLimitToken: async (o: { key: string }) => {
    mocks.bucket(o.key);
    return { allowed: true, retryAfterMs: 0 };
  },
}));
vi.mock("@/lib/api-keys/authenticate", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  authenticateApiKey: mocks.authenticate,
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    records: {
      groupBy: mocks.groupBy,
      findMany: mocks.recordsFindMany,
      count: async () => 0,
    },
    users: { findMany: mocks.usersFindMany, findUnique: async () => null },
    servers: {
      findFirst: mocks.serverFindFirst,
      findMany: mocks.serversFindMany,
    },
    chatMessages: { findMany: mocks.chatFindMany },
    matches: {
      findFirst: mocks.matchFindFirst,
      findMany: async () => [],
      count: async () => 0,
    },
    playerSessions: { findMany: async () => [] },
    groups: { findMany: async () => [] },
    auditLogs: { findMany: async () => [] },
    groupBans: { findMany: async () => [] },
  }),
}));
vi.mock("@/lib/api/tmx", () => ({
  searchTMXMaps: mocks.searchTmxMaps,
  searchTMXMappacks: mocks.searchTmxMappacks,
  getTMXTags: mocks.tags,
}));

import * as profileRoute from "@/app/api/v1/players/[login]/route";
import * as playersRoute from "@/app/api/v1/players/route";
import * as chatLogRoute from "@/app/api/v1/servers/[serverId]/chat/log/route";
import * as personalRoute from "@/app/api/v1/servers/[serverId]/maps/[mapUid]/records/[login]/route";
import * as leaderboardRoute from "@/app/api/v1/servers/[serverId]/maps/[mapUid]/records/route";
import * as latestRoute from "@/app/api/v1/servers/[serverId]/matches/latest/route";
import * as tmxMappacksRoute from "@/app/api/v1/tmx/mappacks/route";
import * as tmxMapsRoute from "@/app/api/v1/tmx/maps/route";
import * as tmxTagsRoute from "@/app/api/v1/tmx/tags/route";
import type { Actor } from "@/lib/actor";
import { apiKeyClaims } from "@/lib/api-keys/authenticate";
import { clearTmxCache } from "@/lib/public-api/tmx";
import { searchChatLogAs } from "@/services/database/chat-messages";
import { getLatestMatchAs } from "@/services/database/matches";
import { getPlayerProfileAs } from "@/services/database/player-profiles";
import {
  getMapLeaderboardAs,
  getPlayerMapRecordAs,
} from "@/services/database/records";
import { API_KEY_SCOPES, sessionClaimsSchema } from "@tmcontrolpanel/shared";
import { ctx, onA, principal, req, serverA } from "./helpers/public-api";

const creator = {
  userId: "user-1",
  login: "creator",
  displayName: "Creator",
  claims: {
    id: "user-1",
    login: "creator",
    displayName: "Creator",
    admin: true,
  },
} as unknown as Actor;
// A server key holds Admin on its server only
const keyActor: Actor = {
  ...creator,
  claims: apiKeyClaims(creator, { type: "server", serverId: "server-a" }, [
    serverA,
  ]),
  apiKeyId: "key-1",
};
// A user who only plays on server-a
const memberActor: Actor = {
  ...creator,
  claims: sessionClaimsSchema.parse({
    id: "user-1",
    login: "creator",
    displayName: "Creator",
    admin: false,
    servers: [{ id: "server-a", name: "A", role: "Member" }],
  }),
};

beforeEach(() => {
  vi.clearAllMocks();
  clearTmxCache();
  mocks.authenticate.mockResolvedValue(withActor(principal()));
  mocks.groupBy.mockResolvedValue([]);
  mocks.recordsFindMany.mockResolvedValue([]);
  mocks.usersFindMany.mockResolvedValue([]);
  mocks.serversFindMany.mockResolvedValue([]);
  mocks.chatFindMany.mockResolvedValue([]);
  mocks.serverFindFirst.mockResolvedValue({
    chatLogEnabled: true,
    chatLogRetentionDays: 30,
  });
});

const withActor = (p: ReturnType<typeof principal>) => ({
  ...p,
  actor: keyActor,
});

const best = (login: string, time: number) => ({ login, _min: { time } });

describe("map leaderboard", () => {
  it("ranks each player's best time, ties sharing a rank", async () => {
    mocks.groupBy.mockResolvedValue([
      best("a", 30000),
      best("b", 31000),
      best("c", 31000),
      best("d", 40000),
    ]);
    mocks.usersFindMany.mockResolvedValue([{ login: "b", nickName: "Bee" }]);
    mocks.recordsFindMany.mockResolvedValue([
      { login: "b", createdAt: new Date("2026-01-02T00:00:00Z") },
      { login: "c", createdAt: new Date("2026-01-03T00:00:00Z") },
    ]);

    const page = await getMapLeaderboardAs(keyActor, "server-a", "uid", 1, 3);

    expect(page.total).toBe(4);
    expect(page.entries.map((e) => [e.rank, e.nickName, e.time])).toEqual([
      [1, null, 30000],
      [2, "Bee", 31000],
      [2, null, 31000],
    ]);
    // Only this server's live, finished records count
    expect(mocks.groupBy.mock.calls[0][0].where).toEqual({
      serverId: "server-a",
      mapUid: "uid",
      deletedAt: null,
      time: { gt: 0 },
      login: { not: null },
    });
  });

  it("keeps ranks across pages", async () => {
    mocks.groupBy.mockResolvedValue([
      best("a", 1000),
      best("b", 2000),
      best("c", 3000),
    ]);
    const page = await getMapLeaderboardAs(keyActor, "server-a", "uid", 2, 2);
    expect(page.entries.map((e) => e.rank)).toEqual([3]);
  });

  it("reads one server only", async () => {
    await expect(
      getMapLeaderboardAs(keyActor, "server-b", "uid", 1, 20),
    ).rejects.toMatchObject({ name: "Unauthorized" });
    await expect(
      getPlayerMapRecordAs(keyActor, "server-b", "uid", "a"),
    ).rejects.toMatchObject({ name: "Unauthorized" });
    expect(mocks.groupBy).not.toHaveBeenCalled();
  });

  it("finds a personal best with its rank, or nothing", async () => {
    mocks.groupBy.mockResolvedValue([best("a", 1000), best("b", 2000)]);
    mocks.recordsFindMany.mockResolvedValue([
      { login: "b", createdAt: new Date("2026-01-02T00:00:00Z") },
    ]);
    await expect(
      getPlayerMapRecordAs(memberActor, "server-a", "uid", "b"),
    ).resolves.toMatchObject({ rank: 2, rankedPlayers: 2, time: 2000 });
    await expect(
      getPlayerMapRecordAs(memberActor, "server-a", "uid", "zed"),
    ).resolves.toBeNull();
  });

  it("serves the leaderboard through the route with its scope and page limits", async () => {
    mocks.groupBy.mockResolvedValue([best("a", 1000)]);
    const path = "/servers/server-a/maps/uid/records";
    const res = await leaderboardRoute.GET(req(path), onA({ mapUid: "uid" }));
    expect(res.status).toBe(200);
    expect((await res.json()).pagination).toEqual({
      page: 1,
      pageSize: 20,
      total: 1,
    });

    const big = await leaderboardRoute.GET(
      req(`${path}?pageSize=101`),
      onA({ mapUid: "uid" }),
    );
    expect(big.status).toBe(400);

    mocks.authenticate.mockResolvedValue(
      withActor(principal(API_KEY_SCOPES.filter((s) => s !== "records:read"))),
    );
    const denied = await leaderboardRoute.GET(
      req(path),
      onA({ mapUid: "uid" }),
    );
    expect(denied.status).toBe(403);
    expect((await denied.json()).error.code).toBe("MissingScope");

    mocks.authenticate.mockResolvedValue(withActor(principal()));
    const other = await leaderboardRoute.GET(
      req("/servers/other/maps/uid/records"),
      ctx({ serverId: "other", mapUid: "uid" }),
    );
    expect(other.status).toBe(403);
  });

  it("answers 404 for a personal best that does not exist", async () => {
    const res = await personalRoute.GET(
      req("/servers/server-a/maps/uid/records/nobody"),
      onA({ mapUid: "uid", login: "nobody" }),
    );
    expect(res.status).toBe(404);
  });
});

describe("chat log", () => {
  const row = (id: string, at: string) => ({
    id,
    login: "p1",
    nickName: "P1",
    message: "hi",
    recipient: null,
    createdAt: new Date(at),
  });
  const now = new Date("2026-06-30T12:00:00Z");

  it("is for moderators only", async () => {
    await expect(
      searchChatLogAs(memberActor, "server-a", { limit: 10 }, now),
    ).rejects.toMatchObject({ name: "Unauthorized" });
    await expect(
      searchChatLogAs(keyActor, "server-b", { limit: 10 }, now),
    ).rejects.toMatchObject({ name: "Unauthorized" });
    expect(mocks.chatFindMany).not.toHaveBeenCalled();
  });

  it("refuses while the log is off", async () => {
    mocks.serverFindFirst.mockResolvedValue({
      chatLogEnabled: false,
      chatLogRetentionDays: 30,
    });
    await expect(
      searchChatLogAs(keyActor, "server-a", { limit: 10 }, now),
    ).rejects.toMatchObject({ name: "ChatLogDisabled" });
    expect(mocks.chatFindMany).not.toHaveBeenCalled();
  });

  it("filters, respects retention and hands out a cursor", async () => {
    mocks.chatFindMany.mockResolvedValue([
      row("3", "2026-06-29T00:00:00Z"),
      row("2", "2026-06-28T00:00:00Z"),
      row("1", "2026-06-27T00:00:00Z"),
    ]);
    const page = await searchChatLogAs(
      keyActor,
      "server-a",
      {
        login: "p1",
        text: "gg",
        from: new Date("2026-01-01T00:00:00Z"),
        limit: 2,
      },
      now,
    );

    expect(page.entries.map((e) => e.id)).toEqual(["3", "2"]);
    expect(page.nextCursor).toEqual(expect.any(String));
    const args = mocks.chatFindMany.mock.calls[0][0];
    expect(args.take).toBe(3);
    expect(args.where.serverId).toBe("server-a");
    expect(args.where.login).toBe("p1");
    // 30 days before "now", later than the requested start
    expect(args.where.createdAt.gte).toEqual(new Date("2026-05-31T12:00:00Z"));
    expect(args.where.AND).toEqual([
      {
        OR: [{ message: { contains: "gg" } }, { nickName: { contains: "gg" } }],
      },
    ]);

    // The next page starts below the cursor
    mocks.chatFindMany.mockResolvedValue([]);
    await searchChatLogAs(
      keyActor,
      "server-a",
      { limit: 2, cursor: page.nextCursor! },
      now,
    );
    expect(mocks.chatFindMany.mock.calls[1][0].where.AND).toEqual([
      {
        OR: [
          { createdAt: { lt: new Date("2026-06-28T00:00:00Z") } },
          { createdAt: new Date("2026-06-28T00:00:00Z"), id: { lt: "2" } },
        ],
      },
    ]);
    await expect(
      searchChatLogAs(keyActor, "server-a", { limit: 2, cursor: "junk" }, now),
    ).rejects.toMatchObject({ name: "ValidationError" });
  });

  it("hides whisper recipients in the response", async () => {
    mocks.chatFindMany.mockResolvedValue([
      { ...row("1", new Date().toISOString()), recipient: "secret-login" },
    ]);
    const res = await chatLogRoute.GET(
      req("/servers/server-a/chat/log?limit=100"),
      onA(),
    );
    const body = await res.json();
    expect(body.data[0].whisper).toBe(true);
    expect(JSON.stringify(body)).not.toContain("secret-login");
    expect(body.nextCursor).toBeNull();

    const tooMany = await chatLogRoute.GET(
      req("/servers/server-a/chat/log?limit=101"),
      onA(),
    );
    expect(tooMany.status).toBe(400);
  });

  it("needs the chat:read scope", async () => {
    mocks.authenticate.mockResolvedValue(
      withActor(principal(API_KEY_SCOPES.filter((s) => s !== "chat:read"))),
    );
    const res = await chatLogRoute.GET(
      req("/servers/server-a/chat/log"),
      onA(),
    );
    expect(res.status).toBe(403);
  });
});

describe("players", () => {
  it("shows nothing for an actor without servers", async () => {
    const stranger = {
      ...creator,
      claims: sessionClaimsSchema.parse({
        id: "u",
        login: "stranger",
        displayName: "S",
        admin: false,
      }),
    } as Actor;
    mocks.serversFindMany.mockResolvedValue([]);
    const profile = await getPlayerProfileAs(stranger, "player");
    expect(profile).toMatchObject({
      servers: [],
      moderation: null,
      canViewChat: false,
    });
    // Only the servers the claims reach are read
    expect(mocks.serversFindMany.mock.calls[0][0].where.id).toEqual({ in: [] });
  });

  it("limits the profile to the servers of a restricted key", async () => {
    mocks.serversFindMany.mockResolvedValue([{ id: "server-a", name: "A" }]);
    await getPlayerProfileAs(keyActor, "player");
    expect(mocks.serversFindMany.mock.calls[0][0].where.id).toEqual({
      in: ["server-a"],
    });
  });

  it("rejects a malformed login and a missing scope", async () => {
    const bad = await profileRoute.GET(
      req("/players/bad%20login"),
      ctx({ login: "bad login" }),
    );
    expect(bad.status).toBe(400);

    mocks.authenticate.mockResolvedValue(
      withActor(principal(API_KEY_SCOPES.filter((s) => s !== "records:read"))),
    );
    const denied = await profileRoute.GET(
      req("/players/p1"),
      ctx({ login: "p1" }),
    );
    expect(denied.status).toBe(403);

    mocks.authenticate.mockResolvedValue(
      withActor(principal(API_KEY_SCOPES.filter((s) => s !== "players:read"))),
    );
    expect(
      (await playersRoute.GET(req("/players?query=ab"), ctx())).status,
    ).toBe(403);
  });

  it("caps the search limit", async () => {
    const res = await playersRoute.GET(req("/players?limit=51"), ctx());
    expect(res.status).toBe(400);
    const ok = await playersRoute.GET(req("/players?query=ab&limit=5"), ctx());
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ data: [] });
  });
});

describe("latest match", () => {
  it("is scoped to the server and answers 404 without matches", async () => {
    await expect(getLatestMatchAs(keyActor, "server-b")).rejects.toMatchObject({
      name: "Unauthorized",
    });
    mocks.matchFindFirst.mockResolvedValue(null);
    const res = await latestRoute.GET(
      req("/servers/server-a/matches/latest"),
      onA(),
    );
    expect(res.status).toBe(404);
    expect(mocks.matchFindFirst.mock.calls[0][0]).toMatchObject({
      where: { serverId: "server-a", deletedAt: null },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
  });
});

describe("TMX search", () => {
  const tmxMap = {
    MapId: 7,
    MapUid: "uid",
    Name: "Map",
    GbxMapName: "$f00Map",
    Authors: [{ User: { UserId: 1, Name: "Author" }, Role: "" }],
    AwardCount: 2,
    Tags: [{ TagId: 1, Name: "Race", Color: "" }],
    Medals: { Author: 1, Gold: 2, Silver: 3, Bronze: 4 },
    HasThumbnail: true,
    Images: [],
  };
  beforeEach(() => {
    mocks.tags.mockResolvedValue([
      { ID: 1, Name: "Race" },
      { ID: 2, Name: "Tech" },
    ]);
    mocks.searchTmxMaps.mockResolvedValue({ More: true, Results: [tmxMap] });
    mocks.searchTmxMappacks.mockResolvedValue({ More: false, Results: [] });
  });

  it("resolves tag names, caches results and rate limits per key", async () => {
    const url = "/tmx/maps?name=a&tags=race,2&limit=5&author=me";
    const first = await tmxMapsRoute.GET(req(url), ctx());
    const body = await first.json();
    expect(body.more).toBe(true);
    expect(body.next).toBe(7);
    expect(body.data[0]).toMatchObject({
      mapId: 7,
      name: "$f00Map",
      url: "https://trackmania.exchange/mapshow/7",
    });
    expect(mocks.searchTmxMaps).toHaveBeenCalledWith(
      { name: "a", author: "me", tag: "1,2" },
      5,
    );

    await tmxMapsRoute.GET(req(url), ctx());
    expect(mocks.searchTmxMaps).toHaveBeenCalledTimes(1);
    expect(mocks.bucket).toHaveBeenCalledWith("tmx-search:key-1");
  });

  it("passes the cursor and rejects unknown tags and big limits", async () => {
    await tmxMapsRoute.GET(req("/tmx/maps?after=7"), ctx());
    expect(mocks.searchTmxMaps).toHaveBeenCalledWith({ after: "7" }, 12);

    const unknown = await tmxMapsRoute.GET(req("/tmx/maps?tags=nope"), ctx());
    expect(unknown.status).toBe(400);
    const big = await tmxMapsRoute.GET(req("/tmx/maps?limit=51"), ctx());
    expect(big.status).toBe(400);
  });

  it("serves map packs and tags", async () => {
    const packs = await tmxMappacksRoute.GET(
      req("/tmx/mappacks?name=cup"),
      ctx(),
    );
    expect(await packs.json()).toEqual({ data: [], more: false, next: null });
    const tags = await tmxTagsRoute.GET(req("/tmx/tags"), ctx());
    expect((await tags.json()).data).toEqual([
      { id: 1, name: "Race" },
      { id: 2, name: "Tech" },
    ]);
  });

  it("needs the maps:read scope", async () => {
    mocks.authenticate.mockResolvedValue(
      withActor(principal(API_KEY_SCOPES.filter((s) => s !== "maps:read"))),
    );
    const res = await tmxMapsRoute.GET(req("/tmx/maps?name=a"), ctx());
    expect(res.status).toBe(403);
    expect(mocks.searchTmxMaps).not.toHaveBeenCalled();
  });
});
