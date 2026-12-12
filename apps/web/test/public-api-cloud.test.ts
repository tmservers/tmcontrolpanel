import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  audit: vi.fn(),
  provider: {} as Record<string, any>,
  getCloudProvider: vi.fn(),
  serverStatus: vi.fn(),
  liveSnapshot: vi.fn(),
  disconnect: vi.fn(),
  reconnect: vi.fn(),
  updateMany: vi.fn(),
}));

const projects = [
  { id: "proj-a", name: "Alpha", provider: "hetzner", region: null },
  { id: "proj-b", name: "Beta", provider: "ec2", region: "eu-west-1" },
];
const panelServers = [
  { id: "server-a", name: "A", host: "1.2.3.4" },
  { id: "server-b", name: "B", host: "1.2.3.4" },
];

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(), withAuth: vi.fn() }));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn() },
}));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/ratelimiter", () => ({
  takeRateLimitToken: async () => ({ allowed: true, retryAfterMs: 0 }),
}));
vi.mock("@/lib/api-keys/authenticate", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  authenticateApiKey: mocks.authenticate,
}));
// The real Hetzner and AWS adapters are never reached
vi.mock("@/lib/cloud/registry", () => ({
  getCloudProvider: mocks.getCloudProvider,
}));
vi.mock("@/lib/redis", () => ({
  getKeyCloudServerTypes: (id: string) => `types:${id}`,
  getKeyCloudLocations: (id: string) => `loc:${id}`,
  getRedisClient: async () => ({
    get: async () => null,
    set: async () => "OK",
  }),
}));
vi.mock("@/lib/gbx-service", () => ({
  gbxService: {
    serverStatus: mocks.serverStatus,
    liveSnapshot: mocks.liveSnapshot,
    disconnect: mocks.disconnect,
    reconnect: mocks.reconnect,
  },
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: mocks.audit,
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    cloudProjects: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { id?: { in: string[] }; name?: { contains: string } };
        }) =>
          projects.filter(
            (p) =>
              (!where.id || where.id.in.includes(p.id)) &&
              (!where.name || p.name.includes(where.name.contains)),
          ),
      ),
    },
    servers: {
      findMany: vi.fn(
        async ({ where }: { where: { host: string | { in: string[] } } }) =>
          panelServers.filter((s) =>
            typeof where.host === "string"
              ? s.host === where.host
              : where.host.in.includes(s.host),
          ),
      ),
    },
    cloudServers: { updateMany: mocks.updateMany },
  }),
}));

import * as metricsRoute from "@/app/api/v1/cloud/projects/[projectId]/machines/[machineId]/metrics/route";
import * as powerRoute from "@/app/api/v1/cloud/projects/[projectId]/machines/[machineId]/power/route";
import * as machineRoute from "@/app/api/v1/cloud/projects/[projectId]/machines/[machineId]/route";
import * as machinesRoute from "@/app/api/v1/cloud/projects/[projectId]/machines/route";
import * as projectsRoute from "@/app/api/v1/cloud/projects/route";
import type { ApiKeyScope } from "@tmcontrolpanel/shared";
import { sessionClaimsSchema } from "@tmcontrolpanel/shared";
import { ctx, req, serverA, serverB } from "./helpers/public-api";

const machine = {
  id: "42",
  name: "tm-box",
  status: "running",
  ipv4: "1.2.3.4",
  privateIpv4: null,
  serverType: "cx22",
  location: "fsn1",
  createdAt: "2026-12-01T00:00:00Z",
  tags: { password: "hunter2", owner: "me" },
};

// A user token whose claims carry the given project roles, as the real authenticator builds them
function userToken(
  claims: Record<string, unknown>,
  scopes: ApiKeyScope[] = ["cloud:read", "cloud:power"],
  target: Record<string, string> = { type: "user", userId: "user-1" },
) {
  return {
    keyId: "key-1",
    name: "Bot",
    scopes,
    target,
    servers: [serverA, serverB],
    actor: {
      userId: "user-1",
      login: "me",
      displayName: "Me",
      claims: sessionClaimsSchema.parse({
        id: "user-1",
        admin: false,
        ...claims,
      }),
      apiKeyId: "key-1",
    },
  };
}

const asAdminOf = (id: string) =>
  userToken({ projects: [{ id, name: id, role: "Admin" }] });
const asModeratorOf = (id: string) =>
  userToken({ projects: [{ id, name: id, role: "Moderator" }] });

const onProject = (extra: Record<string, string> = {}) =>
  ctx({ projectId: "proj-a", ...extra });
const onMachine = ctx({ projectId: "proj-a", machineId: "42" });
const power = (body: unknown) =>
  powerRoute.POST(
    req("/cloud/projects/proj-a/machines/42/power", { method: "POST", body }),
    onMachine,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.provider = {
    kind: "hetzner",
    capabilities: { power: true, metrics: true },
    listServers: vi.fn(async () => [machine]),
    getServer: vi.fn(async (id: string) => (id === "42" ? machine : null)),
    listServerTypes: vi.fn(async () => [
      {
        id: "cx22",
        name: "cx22",
        memoryGb: 4,
        prices: [
          { location: "fsn1", hourly: 0.01, monthly: 5.5, currency: "EUR" },
        ],
      },
    ]),
    getMetrics: vi.fn(async () => ({
      cpuPercent: [{ timestamp: "t", value: 3 }],
      networkInBytes: [],
      networkOutBytes: [],
    })),
    powerOn: vi.fn(),
    powerOff: vi.fn(),
    reboot: vi.fn(),
  };
  mocks.getCloudProvider.mockImplementation(async () => mocks.provider);
  mocks.serverStatus.mockResolvedValue({ isConnected: true });
  mocks.liveSnapshot.mockResolvedValue({ activePlayers: [] });
  mocks.disconnect.mockResolvedValue(undefined);
  mocks.reconnect.mockResolvedValue(undefined);
  mocks.authenticate.mockResolvedValue(asAdminOf("proj-a"));
});

describe("cloud project list", () => {
  it("lists only projects the token's user is a member of, with role and provider", async () => {
    const res = await projectsRoute.GET(req("/cloud/projects"), ctx());
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual([
      {
        id: "proj-a",
        name: "Alpha",
        provider: "hetzner",
        region: null,
        role: "Admin",
      },
    ]);
  });

  it("shows every project to a panel admin and applies q and limit", async () => {
    mocks.authenticate.mockResolvedValue(userToken({ admin: true }));
    let body = await (
      await projectsRoute.GET(req("/cloud/projects"), ctx())
    ).json();
    expect(body.data.map((p: { id: string }) => p.id)).toEqual([
      "proj-a",
      "proj-b",
    ]);
    expect(body.data[0].role).toBeNull();

    body = await (
      await projectsRoute.GET(req("/cloud/projects?q=Bet&limit=1"), ctx())
    ).json();
    expect(body.data.map((p: { id: string }) => p.id)).toEqual(["proj-b"]);
  });

  it("is empty for a user without projects", async () => {
    mocks.authenticate.mockResolvedValue(userToken({}));
    const res = await projectsRoute.GET(req("/cloud/projects"), ctx());
    expect((await res.json()).data).toEqual([]);
  });

  it("needs the cloud:read scope", async () => {
    mocks.authenticate.mockResolvedValue(userToken({}, []));
    const res = await projectsRoute.GET(req("/cloud/projects"), ctx());
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("MissingScope");
  });

  it("is closed to server and group keys", async () => {
    mocks.authenticate.mockResolvedValue(
      userToken({}, ["cloud:read"], { type: "group", groupId: "group-1" }),
    );
    const res = await projectsRoute.GET(req("/cloud/projects"), ctx());
    expect(res.status).toBe(403);
  });
});

describe("cloud machines", () => {
  it("lists machines without tags, with plan, cost and reachable servers", async () => {
    mocks.authenticate.mockResolvedValue(asModeratorOf("proj-a"));
    const res = await machinesRoute.GET(
      req("/cloud/projects/proj-a/machines"),
      onProject(),
    );
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain("tags");
    const [m] = JSON.parse(text).data;
    expect(m).toMatchObject({
      id: "42",
      provider: "hetzner",
      plan: "cx22",
      region: "fsn1",
      publicIp: "1.2.3.4",
      monthlyCost: { amount: 5.5, currency: "EUR" },
      servers: [
        { id: "server-a", name: "A" },
        { id: "server-b", name: "B" },
      ],
    });
  });

  it("hides panel servers the token cannot reach", async () => {
    mocks.authenticate.mockResolvedValue({
      ...asAdminOf("proj-a"),
      servers: [serverA],
    });
    const res = await machineRoute.GET(
      req("/cloud/projects/proj-a/machines/42"),
      onMachine,
    );
    expect((await res.json()).data.servers).toEqual([
      { id: "server-a", name: "A" },
    ]);
  });

  it("denies a project the user is not a member of, without touching the provider", async () => {
    const res = await machinesRoute.GET(
      req("/cloud/projects/proj-b/machines"),
      ctx({ projectId: "proj-b" }),
    );
    expect(res.status).toBe(403);
    expect(mocks.getCloudProvider).not.toHaveBeenCalled();
  });

  it("denies a project excluded by the token's restrictions", async () => {
    // A restricted token's claims only hold the allowed projects
    mocks.authenticate.mockResolvedValue(
      userToken({ projects: [{ id: "proj-b", name: "B", role: "Admin" }] }),
    );
    const res = await machinesRoute.GET(
      req("/cloud/projects/proj-a/machines"),
      onProject(),
    );
    expect(res.status).toBe(403);
  });

  it("returns 404 for a machine outside the project", async () => {
    const res = await machineRoute.GET(
      req("/cloud/projects/proj-a/machines/99"),
      ctx({ projectId: "proj-a", machineId: "99" }),
    );
    expect(res.status).toBe(404);
  });

  it("reads metrics and rejects oversized ranges", async () => {
    let res = await metricsRoute.GET(
      req("/cloud/projects/proj-a/machines/42/metrics"),
      onMachine,
    );
    expect(res.status).toBe(200);
    res = await metricsRoute.GET(
      req(
        "/cloud/projects/proj-a/machines/42/metrics?from=2026-01-01T00:00:00Z&to=2026-12-01T00:00:00Z",
      ),
      onMachine,
    );
    expect(res.status).toBe(400);
  });
});

describe("cloud power", () => {
  it("needs cloud:power", async () => {
    mocks.authenticate.mockResolvedValue(
      userToken({ projects: [{ id: "proj-a", name: "A", role: "Admin" }] }, [
        "cloud:read",
      ]),
    );
    const res = await power({ action: "start" });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("MissingScope");
  });

  it("refuses project moderators, who can only view", async () => {
    mocks.authenticate.mockResolvedValue(asModeratorOf("proj-a"));
    const res = await power({ action: "start" });
    expect(res.status).toBe(403);
    expect(mocks.provider.powerOn).not.toHaveBeenCalled();
  });

  it("allows panel admins on any project", async () => {
    mocks.authenticate.mockResolvedValue(userToken({ admin: true }));
    const res = await power({ action: "start" });
    expect(res.status).toBe(200);
    expect(mocks.provider.powerOn).toHaveBeenCalledWith("42");
  });

  it("starts a machine and audits it", async () => {
    const res = await power({ action: "start" });
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({
      machineId: "42",
      action: "start",
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      "user-1",
      "proj-a",
      "cloud.server.power",
      {
        id: "42",
        action: "on",
      },
    );
  });

  it("asks for confirmation to stop or reboot while players are online", async () => {
    mocks.liveSnapshot.mockResolvedValue({ activePlayers: [{ login: "p" }] });
    for (const action of ["stop", "reboot"]) {
      const res = await power({ action });
      expect(res.status).toBe(409);
      expect((await res.json()).error.code).toBe("ConfirmationRequired");
    }
    expect(mocks.provider.powerOff).not.toHaveBeenCalled();
    expect(mocks.provider.reboot).not.toHaveBeenCalled();

    expect((await power({ action: "reboot", confirm: true })).status).toBe(200);
    expect(mocks.provider.reboot).toHaveBeenCalledWith("42");
  });

  it("treats an unreachable GBX service as busy", async () => {
    mocks.serverStatus.mockRejectedValue(new Error("down"));
    expect((await power({ action: "stop" })).status).toBe(409);
    expect((await power({ action: "stop", confirm: true })).status).toBe(200);
    expect(mocks.provider.powerOff).toHaveBeenCalledWith("42");
  });

  it("stops an idle machine without confirmation", async () => {
    expect((await power({ action: "stop" })).status).toBe(200);
    expect(mocks.provider.powerOff).toHaveBeenCalled();
  });

  it("refuses start and stop where the provider cannot power machines", async () => {
    mocks.provider.capabilities.power = false;
    const res = await power({ action: "stop", confirm: true });
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("CloudCapabilityUnsupported");
    expect((await power({ action: "reboot" })).status).toBe(200);
  });
});
