import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const m = vi.hoisted(() => ({
  event: {} as Record<string, unknown>,
  record: null as Record<string, unknown> | null,
  provider: {
    kind: "ec2",
    listServers: vi.fn(),
    getServer: vi.fn(),
    listServerTypes: vi.fn(),
    listLocations: vi.fn(),
    releaseLeftovers: vi.fn(),
  },
  rejected: vi.fn(),
  freeLogin: vi.fn(),
  chat: vi.fn(),
  call: vi.fn(),
  restore: vi.fn(),
  provision: vi.fn(),
  destroy: vi.fn(),
  apply: vi.fn(),
  live: vi.fn(),
  allowed: vi.fn(),
  status: vi.fn(),
  serverCreate: vi.fn(),
  serverDelete: vi.fn(),
  recordDelete: vi.fn(),
  publish: vi.fn(),
  notify: vi.fn(),
  audit: vi.fn(),
  editAfterRead: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    $transaction: (work: Promise<unknown>[]) => Promise.all(work),
    matchEvents: {
      findMany: async () => {
        const found = { ...m.event };
        if (m.editAfterRead) {
          m.editAfterRead = false;
          m.event.updatedAt = new Date(Date.now() + 1);
        }
        return [found];
      },
      findUniqueOrThrow: async () => ({ ...m.event }),
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        const matches = [
          "status",
          "updatedAt",
          "leaseToken",
          "warnedAt",
          "bootedAt",
          "outageNoticeAt",
          "unreachableSince",
        ].every((key) => !(key in where) || where[key] === m.event[key]);
        if (!matches) return { count: 0 };
        Object.assign(m.event, data);
        return { count: 1 };
      },
    },
    matchServerLogins: {
      findUnique: async () => ({
        id: "login",
        login: "dedi",
        password: "enc:pw",
      }),
    },
    users: {
      findFirst: async () => ({ login: "planner" }),
      findMany: async () => [{ id: "user" }, { id: "admin" }],
    },
    groups: { findFirst: async () => ({ id: "group" }) },
    servers: {
      create: m.serverCreate,
      updateMany: m.serverDelete,
      findFirst: async () => ({ id: "panel" }),
    },
    chatMessages: { deleteMany: async () => ({ count: 0 }) },
    cloudServers: {
      findFirst: async () => m.record,
      deleteMany: m.recordDelete,
    },
    notifications: { createMany: m.notify },
  }),
}));
vi.mock("@/lib/actor", () => ({
  actorForLogin: async () => ({ userId: "user", login: "planner" }),
  requirePermission: m.allowed,
  actorHasPermission: () => true,
}));
vi.mock("@/lib/cloud/registry", () => ({
  getCloudProvider: async () => m.provider,
}));
vi.mock("@/lib/gbx-service", () => ({
  getGbxClient: () => ({ call: m.call }),
  gbxService: {
    serverStatus: m.status,
    liveSnapshot: m.live,
    sendChat: m.chat,
    disconnect: async () => null,
  },
  publishServerEvent: m.publish,
}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/lib/redis", () => ({
  getRedisClient: async () => ({ set: async () => "OK" }),
}));
vi.mock("@/lib/managers/file-manager", () => ({
  getFileManagerHealth: async () => true,
}));
vi.mock("@/lib/server-credentials", () => ({
  decryptServerPassword: (value: string) => value.slice(4),
  encryptServerPassword: (value: string) => `enc:${value}`,
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: m.audit,
}));
vi.mock("@/actions/cloud/server-only/match-setups", () => ({
  applyMatchSetup: m.apply,
  restoreAfterRestart: m.restore,
}));
vi.mock("@/actions/cloud/server-only/match-logins", () => ({
  loginRejected: m.rejected,
  findFreeLogin: m.freeLogin,
  withLoginLock: (run: () => unknown) => run(),
}));
vi.mock("@/actions/cloud/server-only/provision", () => ({
  provisionMachine: m.provision,
  destroyMachine: m.destroy,
}));

import { runMatchEventTick } from "@/actions/cloud/server-only/match-events";

const at = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const messages = () =>
  m.notify.mock.calls.map(([call]) => call.data[0].message as string);
const players = (count: number) =>
  m.live.mockResolvedValue({ activePlayers: Array(count).fill({}) });

beforeEach(() => {
  vi.resetAllMocks();
  m.record = null;
  m.event = {
    id: "event",
    projectId: "project",
    name: "Cup",
    setupId: "setup",
    loginId: "login",
    groupId: "group",
    serverType: "t3.small",
    location: "eu",
    joinPassword: "enc:join",
    includePlugins: false,
    startsAt: at(10),
    endsAt: at(130),
    leadMinutes: 20,
    idleMinutes: 15,
    maxOvertimeMinutes: 60,
    status: "scheduled",
    endRequested: false,
    attempts: 0,
    note: null,
    leaseUntil: null,
    leaseToken: null,
    allowFallback: true,
    replacements: 0,
    checkedAt: null,
    unreachableSince: null,
    outageNoticeAt: null,
    warnedAt: null,
    bootedAt: null,
    machineName: null,
    cloudServerId: null,
    panelServerId: null,
    machineCreatedAt: null,
    readyAt: null,
    lastActiveAt: null,
    createdById: "user",
    updatedAt: new Date(0),
  };
  m.provider.kind = "ec2";
  m.provider.listServers.mockResolvedValue([]);
  m.provision.mockResolvedValue({
    recordId: "record",
    server: { id: "i-1", ipv4: "1.2.3.4" },
    ports: { xmlrpc_port: 5000, fm_port: 3300 },
    credentials: { superadmin_password: "sa", filemanager_password: "fm" },
  });
  const price = (location: string, hourly: number) => ({
    location,
    hourly,
    monthly: 0,
    currency: "USD",
  });
  const plan = { architecture: "x86", cores: 2, memoryGb: 4 };
  m.provider.listServerTypes.mockResolvedValue([
    { ...plan, id: "t3.small", prices: [price("eu", 1), price("eu2", 1)] },
    { ...plan, id: "t3.medium", prices: [price("eu", 1.5)] },
  ]);
  m.provider.listLocations.mockResolvedValue([
    { id: "eu", country: "DE" },
    { id: "eu2", country: "FI" },
  ]);
  m.rejected.mockResolvedValue(false);
  m.call.mockResolvedValue({ Uptime: 3600 });
  m.restore.mockResolvedValue([]);
  players(0);
  m.serverCreate.mockResolvedValue({});
  m.serverDelete.mockResolvedValue({ count: 1 });
  m.status.mockResolvedValue({ isConnected: true });
  m.apply.mockResolvedValue([]);
  m.notify.mockResolvedValue({});
});

describe("creating the machine", () => {
  it("does not create an event edited after the pass read it", async () => {
    m.editAfterRead = true;
    await runMatchEventTick();
    expect(m.provision).not.toHaveBeenCalled();
    expect(m.event.status).toBe("scheduled");
  });

  it("creates it with the stored login and links an encrypted panel server", async () => {
    await runMatchEventTick();
    expect(m.provision.mock.calls[0][2]).toMatchObject({
      dediLogin: "dedi",
      dediPassword: "pw",
      roomPassword: "join",
    });
    expect(m.serverCreate.mock.calls[0][0].data).toMatchObject({
      host: "1.2.3.4",
      password: "enc:sa",
      groupServers: { create: [{ groupId: "group" }] },
    });
    expect(m.event).toMatchObject({
      status: "configuring",
      cloudServerId: "record",
      panelServerId: m.serverCreate.mock.calls[0][0].data.id,
      leaseUntil: null,
      leaseToken: null,
    });
  });

  it("saves the machine name before creating, so a crash leaves a trace", async () => {
    m.provision.mockImplementation(async (_p, _c, input) => {
      expect(m.event.machineName).toBe(input.name);
      throw new Error("boom");
    });
    await runMatchEventTick();
    expect(m.provision).toHaveBeenCalledOnce();
  });

  it("removes a machine left by a crashed attempt before creating another", async () => {
    Object.assign(m.event, {
      status: "creating",
      machineName: "match-cup-old",
    });
    m.provider.listServers.mockResolvedValueOnce([
      { id: "i-old", name: "match-cup-old" },
      { id: "i-other", name: "somebody-elses" },
    ]);
    await runMatchEventTick();
    expect(m.destroy.mock.calls).toEqual([["project", m.provider, "i-old"]]);
    expect(m.destroy.mock.invocationCallOrder[0]).toBeLessThan(
      m.provision.mock.invocationCallOrder[0],
    );
  });

  it("keeps trying on other machines, tells the planner once and stops at the end", async () => {
    m.provision.mockRejectedValue(new Error("no capacity"));
    for (let i = 0; i < 5; i++) await runMatchEventTick();
    expect(m.event).toMatchObject({ status: "creating", attempts: 5 });
    expect(
      m.provision.mock.calls
        .slice(0, 4)
        .map(([, , input]) => `${input.serverType}@${input.location}`),
    ).toEqual(["t3.small@eu", "t3.medium@eu", "t3.small@eu2", "t3.small@eu"]);
    expect(messages()).toEqual(["Match server Cup is delayed"]);

    m.event.endsAt = at(-1);
    await runMatchEventTick();
    expect(m.event.status).toBe("failed");
    expect(m.event.note).toMatch(/no capacity/i);
    expect(messages()[1]).toBe("Match server Cup did not start");
  });

  it("stays on the planned machine without the fallback", async () => {
    m.event.allowFallback = false;
    m.provision.mockRejectedValue(new Error("no capacity"));
    for (let i = 0; i < 3; i++) await runMatchEventTick();
    for (const [, , input] of m.provision.mock.calls) {
      expect(input).toMatchObject({ serverType: "t3.small", location: "eu" });
    }
  });

  it("says which machine it used instead of the planned one", async () => {
    m.provision.mockRejectedValueOnce(new Error("no capacity"));
    await runMatchEventTick();
    await runMatchEventTick();
    expect(m.event.status).toBe("configuring");
    expect(m.event.note).toMatch(/t3\.medium at eu/);
  });

  it("switches to another login when Nadeo rejects the planned one", async () => {
    m.rejected.mockResolvedValue(true);
    m.freeLogin.mockResolvedValue({
      login: { id: "other", login: "dedi2", password: "enc:pw2" },
      rejected: [],
    });
    await runMatchEventTick();
    expect(m.provision.mock.calls[0][2]).toMatchObject({
      dediLogin: "dedi2",
      dediPassword: "pw2",
    });
    expect(m.event.loginId).toBe("other");
  });

  it("deletes the machine it made when another pass took the event over", async () => {
    const made = await m.provision();
    m.provision.mockImplementation(async () => {
      m.event.leaseToken = "somebody-else";
      return made;
    });
    await runMatchEventTick();
    expect(m.destroy).toHaveBeenCalledWith("project", m.provider, "i-1");
    expect(m.serverCreate).not.toHaveBeenCalled();
    expect(m.event).toMatchObject({
      status: "creating",
      leaseToken: "somebody-else",
      cloudServerId: null,
    });
  });

  it("does not create anything once the planner lost access", async () => {
    m.allowed.mockImplementation(() => {
      throw Object.assign(new Error("Unauthorized"), { name: "Unauthorized" });
    });
    await runMatchEventTick();
    expect(m.provision).not.toHaveBeenCalled();
    expect(m.event.status).toBe("failed");
  });
});

describe("applying the setup", () => {
  beforeEach(() =>
    Object.assign(m.event, {
      status: "configuring",
      panelServerId: "panel",
      machineCreatedAt: at(-5),
    }),
  );

  it("waits while the server is still installing", async () => {
    m.status.mockResolvedValue({ isConnected: false });
    await runMatchEventTick();
    expect(m.apply).not.toHaveBeenCalled();
    expect(m.event.status).toBe("configuring");
  });

  it("applies it once and reports warnings", async () => {
    m.apply.mockResolvedValue(["2 mode settings are unknown"]);
    await runMatchEventTick();
    expect(m.event).toMatchObject({
      status: "ready",
      note: "2 mode settings are unknown",
    });
    expect(messages()).toEqual(["Match server Cup is ready, with warnings"]);
  });

  it("hands the server over when it never comes online, so an admin can fix it", async () => {
    m.status.mockResolvedValue({ isConnected: false });
    m.event.machineCreatedAt = at(-41);
    m.event.replacements = 2;
    await runMatchEventTick();
    expect(m.event.status).toBe("ready");
    expect(messages()).toEqual(["Match server Cup needs attention"]);
  });
});

describe("a machine that never comes online", () => {
  beforeEach(() =>
    Object.assign(m.event, {
      status: "configuring",
      panelServerId: "panel",
      machineName: "match-cup-old",
      machineCreatedAt: at(-13),
    }),
  );

  it("is deleted before another one is created", async () => {
    m.status.mockResolvedValue({ isConnected: false });
    m.provider.listServers.mockResolvedValueOnce([
      { id: "i-old", name: "match-cup-old" },
    ]);
    await runMatchEventTick();
    expect(m.event).toMatchObject({ status: "creating", replacements: 1 });
    await runMatchEventTick();
    expect(m.serverDelete).toHaveBeenCalledOnce();
    expect(m.destroy).toHaveBeenCalledWith("project", m.provider, "i-old");
    expect(m.destroy.mock.invocationCallOrder[0]).toBeLessThan(
      m.provision.mock.invocationCallOrder[0],
    );
    expect(m.event.status).toBe("configuring");
  });

  it("is kept when only the GBX service is down", async () => {
    m.status.mockRejectedValue(new Error("service down"));
    await runMatchEventTick();
    expect(m.event).toMatchObject({ status: "configuring", replacements: 0 });
  });

  it("is never replaced once the server has been ready", async () => {
    m.status.mockResolvedValue({ isConnected: false });
    m.event.readyAt = at(-60);
    await runMatchEventTick();
    expect(m.event).toMatchObject({ status: "ready", replacements: 0 });
  });
});

describe("checking before the start", () => {
  beforeEach(() =>
    Object.assign(m.event, { startsAt: at(120), endsAt: at(240) }),
  );

  it("checks once when all is well", async () => {
    await runMatchEventTick();
    await runMatchEventTick();
    expect(m.rejected).toHaveBeenCalledOnce();
    expect(m.event.status).toBe("scheduled");
    expect(messages()).toEqual([]);
  });

  it("tells the planner about a rejected login hours ahead, not after one hiccup", async () => {
    m.rejected.mockResolvedValue(true);
    m.freeLogin.mockResolvedValue({ login: null, rejected: [] });
    await runMatchEventTick();
    expect(messages()).toEqual([]);
    for (let i = 0; i < 4; i++) await runMatchEventTick();
    expect(messages()).toEqual(["Match server Cup has a problem"]);
    expect(m.event.note).toMatch(/Nadeo rejects/);
    expect(m.event.status).toBe("scheduled");
  });
});

describe("watching a ready server", () => {
  beforeEach(() =>
    Object.assign(m.event, {
      status: "ready",
      panelServerId: "panel",
      startsAt: at(-200),
      endsAt: at(-20),
      readyAt: at(-210),
      lastActiveAt: at(-30),
    }),
  );

  it("keeps a server it can't reach: a match may be running on it", async () => {
    m.status.mockResolvedValue({ isConnected: false });
    await runMatchEventTick();
    expect(m.destroy).not.toHaveBeenCalled();
    expect(m.event.status).toBe("ready");
    expect(messages()).toEqual([]);

    m.event.unreachableSince = at(-6);
    await runMatchEventTick();
    await runMatchEventTick();
    expect(messages()).toEqual(["Match server Cup can't be reached"]);

    m.status.mockResolvedValue({ isConnected: true });
    players(2);
    await runMatchEventTick();
    expect(messages()[1]).toBe("Match server Cup is reachable again");
    expect(m.event).toMatchObject({
      unreachableSince: null,
      outageNoticeAt: null,
    });
  });

  it("doesn't trust a connection that no longer answers", async () => {
    m.call.mockRejectedValue(new Error("timeout"));
    await runMatchEventTick();
    expect(m.destroy).not.toHaveBeenCalled();
    expect(m.event.unreachableSince).toBeInstanceOf(Date);
  });

  it("puts the name and options back once after a restart", async () => {
    players(2);
    await runMatchEventTick();
    await runMatchEventTick();
    expect(m.restore).not.toHaveBeenCalled();
    m.call.mockResolvedValue({ Uptime: 20 });
    await runMatchEventTick();
    await runMatchEventTick();
    expect(m.restore).toHaveBeenCalledOnce();
    expect(m.restore.mock.calls[0].slice(1)).toEqual(["setup", "panel", "Cup"]);
    expect(messages()).toEqual(["Match server Cup restarted"]);
  });

  it("warns the planner and the players once before the overtime limit", async () => {
    players(2);
    m.event.endsAt = at(-50);
    await runMatchEventTick();
    await runMatchEventTick();
    expect(messages()).toEqual(["Match server Cup is deleted in 10 min"]);
    expect(m.chat).toHaveBeenCalledOnce();
  });
});

describe("deleting the machine", () => {
  beforeEach(() => {
    m.record = { externalId: "i-1" };
    Object.assign(m.event, {
      status: "ready",
      panelServerId: "panel",
      cloudServerId: "record",
      startsAt: at(-200),
      endsAt: at(-20),
      readyAt: at(-210),
      lastActiveAt: at(-30),
    });
  });

  it("removes the panel server and the machine after the end once it is empty", async () => {
    await runMatchEventTick();
    expect(m.serverDelete).toHaveBeenCalledOnce();
    expect(m.destroy).toHaveBeenCalledWith("project", m.provider, "i-1");
    expect(m.event).toMatchObject({ status: "done", joinPassword: null });
  });

  it("keeps it while players are on, but never past the overtime limit", async () => {
    players(2);
    await runMatchEventTick();
    expect(m.destroy).not.toHaveBeenCalled();
    m.event.endsAt = at(-61);
    await runMatchEventTick();
    expect(m.destroy).toHaveBeenCalledOnce();
  });

  it("keeps trying when the provider refuses, and warns only once", async () => {
    m.destroy.mockRejectedValue(new Error("api down"));
    await runMatchEventTick();
    expect(messages()).toEqual([]);
    for (let i = 0; i < 4; i++) await runMatchEventTick();
    expect(m.event.status).toBe("deleting");
    expect(m.event.note).toMatch(/still cost money/);
    expect(messages()).toEqual(["Match server Cup could not be deleted"]);
    // A machine that keeps costing money also concerns the panel admins
    expect(
      m.notify.mock.calls[0][0].data.map((n: { userId: string }) => n.userId),
    ).toEqual(["user", "admin"]);
    m.destroy.mockResolvedValue(undefined);
    await runMatchEventTick();
    expect(m.event).toMatchObject({ status: "done", note: null });
  });

  it("finishes when somebody already deleted the Hetzner server", async () => {
    m.provider.kind = "hetzner";
    m.provider.getServer.mockResolvedValue(null);
    await runMatchEventTick();
    expect(m.destroy).not.toHaveBeenCalled();
    expect(m.event.status).toBe("done");
  });

  it("is not over while the provider still lists the machine", async () => {
    m.event.machineName = "match-cup-x";
    const listed = { id: "i-1", name: "match-cup-x", status: "running" };
    m.provider.listServers.mockResolvedValue([listed]);
    await runMatchEventTick();
    expect(m.event.status).toBe("deleting");
    m.provider.listServers.mockResolvedValue([
      { ...listed, status: "deleting" },
    ]);
    await runMatchEventTick();
    expect(m.event.status).toBe("done");
  });

  it("retries a leftover IP, but an access key without that right can't block the end", async () => {
    m.event.machineName = "match-cup-x";
    m.provider.releaseLeftovers.mockRejectedValue(new Error("denied"));
    for (let i = 0; i < 4; i++) await runMatchEventTick();
    expect(m.event.status).toBe("deleting");
    await runMatchEventTick();
    expect(m.event.status).toBe("done");
  });
});
