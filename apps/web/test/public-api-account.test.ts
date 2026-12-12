import { sessionClaimsSchema } from "@tmcontrolpanel/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  serverStatus: vi.fn(),
  findUser: vi.fn(),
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
  getClient: () => ({ users: { findUnique: mocks.findUser } }),
}));
vi.mock("@/lib/gbx-service", () => ({
  gbxService: { serverStatus: mocks.serverStatus },
}));

import * as meRoute from "@/app/api/v1/me/route";
import * as serversRoute from "@/app/api/v1/servers/route";
import {
  type ApiKeyRestrictions,
  restrictClaims,
} from "@/lib/api-keys/authenticate";
import { ctx, principal, req, serverA, serverB } from "./helpers/public-api";

const serverC = { id: "server-c", name: "Alpha Cup", description: "c" };

function claims(over: Record<string, unknown> = {}) {
  return sessionClaimsSchema.parse({
    id: "user-1",
    login: "marijn",
    displayName: "Marijn",
    admin: false,
    ...over,
  });
}

function userToken(
  c: ReturnType<typeof claims>,
  servers = [serverA, serverB, serverC],
  restrictions: ApiKeyRestrictions = {
    serverIds: null,
    groupIds: null,
    projectIds: null,
  },
) {
  return {
    ...principal(["server:read"]),
    target: { type: "user", userId: "user-1" },
    servers,
    restrictions,
    actor: { userId: "user-1", login: "marijn", displayName: "x", claims: c },
  };
}

const get = (route: { GET: (...a: never[]) => unknown }, path: string) =>
  (route.GET as (r: unknown, c: unknown) => Promise<Response>)(
    req(path),
    ctx(),
  );

beforeEach(() => {
  vi.resetAllMocks();
  mocks.serverStatus.mockImplementation(async (id: string) => ({
    isConnected: id === "server-a",
  }));
  mocks.findUser.mockResolvedValue({ ubiUid: "ubi-1" });
});

describe("GET /api/v1/me", () => {
  it("describes the user with roles, scopes and restrictions", async () => {
    mocks.authenticate.mockResolvedValue(
      userToken(
        claims({
          permissions: ["servers:view"],
          groups: [
            { id: "g1", name: "League", role: "Moderator", servers: [] },
          ],
          projects: [{ id: "p1", name: "Cloud", role: "Admin" }],
        }),
        [serverA],
        { serverIds: ["server-a"], groupIds: null, projectIds: null },
      ),
    );
    const res = await get(meRoute, "/me");
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({
      id: "user-1",
      login: "marijn",
      displayName: "Marijn",
      avatarUrl: "https://avatars.ubisoft.com/ubi-1/default_146_146.png",
      panelAdmin: false,
      permissions: ["servers:view"],
      serverCount: 1,
      groups: [{ id: "g1", name: "League", role: "Moderator" }],
      cloudProjects: [{ id: "p1", name: "Cloud", role: "Admin" }],
      token: {
        id: "key-1",
        name: "Bot",
        scopes: ["server:read"],
        restricted: true,
        restrictions: {
          serverIds: ["server-a"],
          groupIds: null,
          projectIds: null,
        },
      },
    });
  });

  it("returns a null avatar for an account without a Ubisoft id", async () => {
    mocks.authenticate.mockResolvedValue(userToken(claims()));
    mocks.findUser.mockResolvedValue({ ubiUid: null });
    const res = await get(meRoute, "/me");
    expect((await res.json()).data.avatarUrl).toBeNull();
  });

  it.each([
    ["server", { type: "server", serverId: "server-a" }],
    ["group", { type: "group", groupId: "group-1" }],
  ])("refuses a %s key", async (_, target) => {
    mocks.authenticate.mockResolvedValue({ ...principal(), target });
    const res = await get(meRoute, "/me");
    expect(res.status).toBe(403);
    expect(mocks.findUser).not.toHaveBeenCalled();
  });
});

describe("GET /api/v1/servers for user tokens", () => {
  it("reports direct and group-derived roles and the online state", async () => {
    mocks.authenticate.mockResolvedValue(
      userToken(
        claims({
          servers: [{ id: "server-a", name: "A", role: "Admin" }],
          groups: [
            {
              id: "g1",
              name: "League",
              role: "Moderator",
              servers: [{ id: "server-b", name: "B" }],
            },
          ],
        }),
        [serverA, serverB],
      ),
    );
    const res = await get(serversRoute, "/servers");
    expect((await res.json()).data).toEqual([
      { ...serverA, role: "Admin", access: "direct", online: true },
      { ...serverB, role: "Moderator", access: "group", online: false },
    ]);
  });

  it("takes the highest role when a server is reachable both ways", async () => {
    mocks.authenticate.mockResolvedValue(
      userToken(
        claims({
          servers: [{ id: "server-a", name: "A", role: "Member" }],
          groups: [
            {
              id: "g1",
              name: "League",
              role: "Admin",
              servers: [{ id: "server-a", name: "A" }],
            },
          ],
        }),
        [serverA],
      ),
    );
    const [entry] = (await (await get(serversRoute, "/servers")).json()).data;
    expect(entry).toMatchObject({ role: "Admin", access: "group" });
  });

  it("shows a panel admin every server as Admin", async () => {
    mocks.authenticate.mockResolvedValue(
      userToken(claims({ admin: true }), [serverA, serverB]),
    );
    const { data } = await (await get(serversRoute, "/servers")).json();
    expect(data.map((s: { role: string }) => s.role)).toEqual([
      "Admin",
      "Admin",
    ]);
    expect(data[0].access).toBe("panel-admin");
  });

  it("only lists servers inside the token's restrictions", async () => {
    const full = claims({
      servers: [
        { id: "server-a", name: "A", role: "Admin" },
        { id: "server-b", name: "B", role: "Admin" },
      ],
    });
    const restrictions: ApiKeyRestrictions = {
      serverIds: ["server-b"],
      groupIds: null,
      projectIds: null,
    };
    mocks.authenticate.mockResolvedValue(
      userToken(restrictClaims(full, restrictions), [serverB], restrictions),
    );
    const { data } = await (await get(serversRoute, "/servers")).json();
    expect(data.map((s: { id: string }) => s.id)).toEqual(["server-b"]);
    expect(mocks.serverStatus).not.toHaveBeenCalledWith("server-a");
  });

  it("searches by name with prefix matches first and honours limit", async () => {
    mocks.authenticate.mockResolvedValue(
      userToken(
        claims({
          servers: [
            { id: "server-a", name: "A", role: "Admin" },
            { id: "server-b", name: "B", role: "Admin" },
            { id: "server-c", name: "Alpha Cup", role: "Admin" },
          ],
        }),
        [
          serverA,
          serverB,
          serverC,
          { id: "server-d", name: "Beta Alp", description: "" },
        ],
      ),
    );
    const names = async (path: string) =>
      (await (await get(serversRoute, path)).json()).data.map(
        (s: { name: string }) => s.name,
      );
    expect(await names("/servers?q=alp")).toEqual(["Alpha Cup", "Beta Alp"]);
    expect(await names("/servers?q=ALP&limit=1")).toEqual(["Alpha Cup"]);
    expect(await names("/servers?q=zzz")).toEqual([]);
  });

  it("rejects an invalid limit", async () => {
    mocks.authenticate.mockResolvedValue(userToken(claims()));
    expect((await get(serversRoute, "/servers?limit=0")).status).toBe(400);
    expect((await get(serversRoute, "/servers?limit=101")).status).toBe(400);
  });
});

describe("GET /api/v1/servers for server and group keys", () => {
  it("keeps the plain list without role or online state", async () => {
    mocks.authenticate.mockResolvedValue(principal());
    const res = await get(serversRoute, "/servers");
    expect((await res.json()).data).toEqual([serverA, serverB]);
    expect(mocks.serverStatus).not.toHaveBeenCalled();
  });
});
