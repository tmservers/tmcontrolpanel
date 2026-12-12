import {
  createEmptyLiveInfo,
  DEFAULT_WATCHDOG_SETTINGS,
} from "@tmcontrolpanel/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  findServer: vi.fn(),
  findMap: vi.fn(),
  serverStatus: vi.fn(),
  liveSnapshot: vi.fn(),
  multicall: vi.fn(),
  watchdog: vi.fn(),
  saveWatchdog: vi.fn(),
  acknowledge: vi.fn(),
  events: vi.fn(),
  statusPage: vi.fn(),
  saveStatusPage: vi.fn(),
  regenerate: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(), withAuth: vi.fn() }));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn() },
  getLogger: () => ({ warn: vi.fn(), error: vi.fn() }),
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
    servers: { findFirst: mocks.findServer },
    maps: { findFirst: mocks.findMap },
  }),
}));
vi.mock("@/lib/gbx-service", () => ({
  gbxService: {
    serverStatus: mocks.serverStatus,
    liveSnapshot: mocks.liveSnapshot,
  },
  getGbxClient: () => ({ multicall: mocks.multicall }),
}));
vi.mock("@/services/database/watchdog", () => ({
  getWatchdogSettingsAs: mocks.watchdog,
  getWatchdogEventsAs: mocks.events,
}));
vi.mock("@/actions/database/server-only/watchdog", () => ({
  saveServerWatchdogAs: mocks.saveWatchdog,
  acknowledgeWatchdogAs: mocks.acknowledge,
}));
vi.mock("@/services/public-status", () => ({
  getServerStatusPageAs: mocks.statusPage,
}));
vi.mock("@/actions/database/server-only/status-page", () => ({
  saveServerStatusPageAs: mocks.saveStatusPage,
  regenerateServerStatusPageSlugAs: mocks.regenerate,
}));

import * as statusPageRoute from "@/app/api/v1/servers/[serverId]/status-page/route";
import * as statusRoute from "@/app/api/v1/servers/[serverId]/status/route";
import * as acknowledgeRoute from "@/app/api/v1/servers/[serverId]/watchdog/acknowledge/route";
import * as eventsRoute from "@/app/api/v1/servers/[serverId]/watchdog/events/route";
import * as watchdogRoute from "@/app/api/v1/servers/[serverId]/watchdog/route";
import * as batchRoute from "@/app/api/v1/servers/status/route";
import { apiKeyClaims } from "@/lib/api-keys/authenticate";
import { clearServerStatusCache } from "@/services/server-status";
import { ServerError } from "@/types/responses";
import type { ApiKeyScope } from "@tmcontrolpanel/shared";
import {
  ctx,
  onA,
  principal,
  req,
  serverA,
  serverB,
} from "./helpers/public-api";

// A key actor with real claims, so the services' permission checks run
const keyActor = {
  userId: "user-1",
  login: "creator",
  displayName: "Creator",
  apiKeyId: "key-1",
  claims: apiKeyClaims(
    {
      userId: "user-1",
      login: "creator",
      displayName: "Creator",
      claims: { id: "user-1" },
    } as never,
    { type: "group", groupId: "group-1" },
    [serverA, serverB],
    "Group",
  ),
};

function keyWith(scopes?: readonly ApiKeyScope[]) {
  return { ...principal(scopes), actor: keyActor };
}

function online() {
  mocks.serverStatus.mockResolvedValue({
    isConnected: true,
    connectedAt: Date.parse("2026-12-01T10:00:00.000Z"),
  });
  const liveInfo = createEmptyLiveInfo();
  liveInfo.type = "timeattack";
  mocks.liveSnapshot.mockResolvedValue({
    liveInfo,
    activePlayers: [
      { login: "a", nickName: "A", spectatorStatus: 0 },
      { login: "b", nickName: "B", spectatorStatus: 0 },
      { login: "c", nickName: "C", spectatorStatus: 2551101 },
    ],
    activeMap: "uid-1",
  });
  mocks.multicall.mockResolvedValue([
    { UId: "uid-1", Name: "$f00Red", AuthorNickname: "", AuthorTime: 30000 },
    {
      Name: "$oMy $fffServer",
      Password: "secret",
      CurrentMaxPlayers: 32,
      CurrentMaxSpectators: 8,
    },
    { Login: "serverlogin" },
  ]);
}

const getStatus = (serverId = "server-a") =>
  statusRoute.GET(req(`/servers/${serverId}/status`), ctx({ serverId }));

beforeEach(() => {
  vi.clearAllMocks();
  clearServerStatusCache();
  mocks.authenticate.mockResolvedValue(keyWith(["status:read"]));
  mocks.findServer.mockResolvedValue({ name: "Panel name" });
  mocks.findMap.mockResolvedValue({
    thumbnailUrl: "https://img/x.jpg",
    authorNickname: "Author",
  });
  online();
});

describe("v1 server status", () => {
  it("returns the live status without the join link", async () => {
    const res = await getStatus();
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({
      id: "server-a",
      online: true,
      connectedAt: "2026-12-01T10:00:00.000Z",
      name: "$oMy $fffServer",
      plainName: "My Server",
      playerCount: 2,
      spectatorCount: 1,
      maxPlayers: 32,
      maxSpectators: 8,
      map: {
        uid: "uid-1",
        name: "$f00Red",
        plainName: "Red",
        author: "Author",
        authorTime: 30000,
        thumbnailUrl: "https://img/x.jpg",
      },
      mode: "Time Attack",
      joinLink: null,
      updatedAt: expect.any(String),
    });
  });

  it("adds the join link for keys with settings:read", async () => {
    mocks.authenticate.mockResolvedValue(
      keyWith(["status:read", "settings:read"]),
    );
    const res = await getStatus();
    expect((await res.json()).data.joinLink).toBe(
      "#qjoin=serverlogin:secret@Trackmania",
    );
  });

  it("serves repeated reads from the cache", async () => {
    await getStatus();
    await getStatus();
    expect(mocks.serverStatus).toHaveBeenCalledTimes(1);
    expect(mocks.multicall).toHaveBeenCalledTimes(1);
  });

  it("skips the dedicated server while it is offline", async () => {
    mocks.serverStatus.mockResolvedValue({ isConnected: false });
    const res = await getStatus();
    expect((await res.json()).data).toMatchObject({
      online: false,
      connectedAt: null,
      name: "Panel name",
      playerCount: 0,
      map: null,
      joinLink: null,
    });
    expect(mocks.multicall).not.toHaveBeenCalled();
    expect(mocks.liveSnapshot).not.toHaveBeenCalled();
  });

  it("needs status:read and a reachable server", async () => {
    mocks.authenticate.mockResolvedValue(keyWith(["server:read"]));
    expect((await getStatus()).status).toBe(403);

    mocks.authenticate.mockResolvedValue(keyWith(["status:read"]));
    expect((await getStatus("server-c")).status).toBe(403);
    expect(mocks.serverStatus).not.toHaveBeenCalled();
  });

  it("lists every reachable server, or the given ones", async () => {
    const all = await batchRoute.GET(req("/servers/status"), ctx());
    expect((await all.json()).data.map((s: { id: string }) => s.id)).toEqual([
      "server-a",
      "server-b",
    ]);

    const one = await batchRoute.GET(
      req("/servers/status?ids=server-b,server-b"),
      ctx(),
    );
    expect((await one.json()).data.map((s: { id: string }) => s.id)).toEqual([
      "server-b",
    ]);
  });

  it("refuses batch ids the key cannot reach", async () => {
    const res = await batchRoute.GET(
      req("/servers/status?ids=server-a,server-c"),
      ctx(),
    );
    expect(res.status).toBe(403);
    expect(mocks.serverStatus).not.toHaveBeenCalled();
    expect(
      (await batchRoute.GET(req("/servers/status?ids=,"), ctx())).status,
    ).toBe(400);
  });
});

describe("v1 watchdog", () => {
  beforeEach(() => {
    mocks.authenticate.mockResolvedValue(
      keyWith(["watchdog:read", "watchdog:write"]),
    );
    mocks.watchdog.mockResolvedValue(DEFAULT_WATCHDOG_SETTINGS);
    mocks.saveWatchdog.mockImplementation(async (_a, _s, values) => values);
  });

  it("returns the settings", async () => {
    const res = await watchdogRoute.GET(
      req("/servers/server-a/watchdog"),
      onA(),
    );
    expect(mocks.watchdog).toHaveBeenCalledWith(keyActor, "server-a");
    expect((await res.json()).data).toEqual(DEFAULT_WATCHDOG_SETTINGS);
  });

  it("merges changes onto the current settings", async () => {
    const res = await watchdogRoute.PUT(
      req("/servers/server-a/watchdog", {
        method: "PUT",
        body: { enabled: true, offlineSec: 300 },
      }),
      onA(),
    );
    expect(res.status).toBe(200);
    expect(mocks.saveWatchdog).toHaveBeenCalledWith(keyActor, "server-a", {
      ...DEFAULT_WATCHDOG_SETTINGS,
      enabled: true,
      offlineSec: 300,
    });
  });

  it("rejects empty and invalid changes", async () => {
    for (const body of [{}, { maxAttempts: 50 }, { action: "explode" }]) {
      const res = await watchdogRoute.PUT(
        req("/servers/server-a/watchdog", { method: "PUT", body }),
        onA(),
      );
      expect(res.status).toBe(400);
    }
    expect(mocks.saveWatchdog).not.toHaveBeenCalled();
  });

  it("needs watchdog:write to change and watchdog:read to read", async () => {
    mocks.authenticate.mockResolvedValue(keyWith(["watchdog:read"]));
    const put = await watchdogRoute.PUT(
      req("/servers/server-a/watchdog", {
        method: "PUT",
        body: { enabled: true },
      }),
      onA(),
    );
    expect(put.status).toBe(403);

    mocks.authenticate.mockResolvedValue(keyWith(["status:read"]));
    const get = await eventsRoute.GET(
      req("/servers/server-a/watchdog/events"),
      onA(),
    );
    expect(get.status).toBe(403);
    expect(mocks.events).not.toHaveBeenCalled();
  });

  it("acknowledges the incident with watchdog:write", async () => {
    mocks.acknowledge.mockResolvedValue(undefined);
    const res = await acknowledgeRoute.POST(
      req("/servers/server-a/watchdog/acknowledge", { method: "POST" }),
      onA(),
    );
    expect(res.status).toBe(204);
    expect(mocks.acknowledge).toHaveBeenCalledWith(keyActor, "server-a");
  });

  it("answers 409 when there is no incident to acknowledge", async () => {
    mocks.acknowledge.mockRejectedValue(
      new ServerError("No incident", "NoWatchdogIncident"),
    );
    const res = await acknowledgeRoute.POST(
      req("/servers/server-a/watchdog/acknowledge", { method: "POST" }),
      onA(),
    );
    expect(res.status).toBe(409);
  });

  it("refuses to acknowledge without watchdog:write", async () => {
    mocks.authenticate.mockResolvedValue(keyWith(["watchdog:read"]));
    const res = await acknowledgeRoute.POST(
      req("/servers/server-a/watchdog/acknowledge", { method: "POST" }),
      onA(),
    );
    expect(res.status).toBe(403);
    expect(mocks.acknowledge).not.toHaveBeenCalled();
  });

  it("flattens recorded events into the contract", async () => {
    mocks.events.mockResolvedValue({
      enabled: true,
      recorded: true,
      events: [
        {
          id: "evt-2",
          type: "watchdog.recovering",
          occurredAt: "2026-12-01T10:05:00.000Z",
          data: {
            action: "restart",
            reason: "offline",
            attempt: 1,
            maxAttempts: 3,
            ok: true,
            extra: "dropped",
          },
        },
      ],
    });
    const res = await eventsRoute.GET(
      req("/servers/server-a/watchdog/events?limit=5"),
      onA(),
    );
    expect(mocks.events).toHaveBeenCalledWith(keyActor, "server-a", 5);
    expect((await res.json()).data).toEqual({
      enabled: true,
      recorded: true,
      events: [
        {
          id: "evt-2",
          type: "watchdog.recovering",
          occurredAt: "2026-12-01T10:05:00.000Z",
          action: "restart",
          reason: "offline",
          attempt: 1,
          maxAttempts: 3,
          ok: true,
        },
      ],
    });
  });
});

describe("v1 status page", () => {
  const settings = {
    enabled: false,
    showPlayers: true,
    showLeaderboard: true,
    showMatches: true,
    showRecords: true,
  };
  const put = (body: unknown) =>
    statusPageRoute.PUT(
      req("/servers/server-a/status-page", { method: "PUT", body }),
      onA(),
    );

  beforeEach(() => {
    mocks.authenticate.mockResolvedValue(
      keyWith(["status:read", "settings:write"]),
    );
    mocks.statusPage.mockResolvedValue({ settings, slug: "old-slug" });
    mocks.saveStatusPage.mockImplementation(async (_a, _s, values) => ({
      settings: values,
      slug: "old-slug",
    }));
    mocks.regenerate.mockResolvedValue({ settings, slug: "new-slug" });
  });

  it("returns the settings with the public link", async () => {
    const res = await statusPageRoute.GET(
      req("/servers/server-a/status-page"),
      onA(),
    );
    expect((await res.json()).data).toEqual({
      ...settings,
      slug: "old-slug",
      url: "http://localhost/status/old-slug",
    });
  });

  it("saves changes and regenerates the slug", async () => {
    const res = await put({ enabled: true, regenerateSlug: true });
    expect(mocks.saveStatusPage).toHaveBeenCalledWith(keyActor, "server-a", {
      ...settings,
      enabled: true,
    });
    expect(mocks.regenerate).toHaveBeenCalledWith(keyActor, "server-a");
    expect((await res.json()).data.slug).toBe("new-slug");
  });

  it("creates a missing page instead of regenerating its slug", async () => {
    mocks.statusPage.mockResolvedValue({ settings, slug: null });
    await put({ regenerateSlug: true });
    expect(mocks.saveStatusPage).toHaveBeenCalledWith(
      keyActor,
      "server-a",
      settings,
    );
    expect(mocks.regenerate).not.toHaveBeenCalled();
  });

  it("needs settings:write to change", async () => {
    mocks.authenticate.mockResolvedValue(keyWith(["status:read"]));
    expect((await put({ enabled: true })).status).toBe(403);
    expect((await put({})).status).toBe(403);
    mocks.authenticate.mockResolvedValue(keyWith(["settings:write"]));
    expect((await put({})).status).toBe(400);
    expect(mocks.saveStatusPage).not.toHaveBeenCalled();
  });
});
