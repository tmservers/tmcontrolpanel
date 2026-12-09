import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const m = vi.hoisted(() => ({
  event: {} as Record<string, unknown>,
  record: null as Record<string, unknown> | null,
  provider: {
    kind: "ec2",
    listServers: vi.fn(),
    getServer: vi.fn(),
  },
  provision: vi.fn(),
  destroy: vi.fn(),
  apply: vi.fn(),
  activity: vi.fn(),
  allowed: vi.fn(),
  status: vi.fn(),
  serverCreate: vi.fn(),
  serverDelete: vi.fn(),
  recordDelete: vi.fn(),
  publish: vi.fn(),
  notify: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    $transaction: (work: Promise<unknown>[]) => Promise.all(work),
    matchEvents: {
      findMany: async () => [{ ...m.event }],
      findUniqueOrThrow: async () => ({ ...m.event }),
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        if (where.status && where.status !== m.event.status)
          return { count: 0 };
        Object.assign(m.event, data);
        return { count: 1 };
      },
    },
    matchServerLogins: {
      findUnique: async () => ({ login: "dedi", password: "enc:pw" }),
    },
    users: { findFirst: async () => ({ login: "planner" }) },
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
    notifications: { create: m.notify },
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
  gbxService: { serverStatus: m.status, disconnect: async () => null },
  publishServerEvent: m.publish,
}));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));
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
}));
vi.mock("@/actions/cloud/server-only/power", () => ({
  serversActivity: m.activity,
}));
vi.mock("@/actions/cloud/server-only/provision", () => ({
  provisionMachine: m.provision,
  destroyMachine: m.destroy,
}));

import { runMatchEventTick } from "@/actions/cloud/server-only/match-events";

const at = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const messages = () =>
  m.notify.mock.calls.map(([call]) => call.data.message as string);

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
    machineName: null,
    cloudServerId: null,
    panelServerId: null,
    machineCreatedAt: null,
    readyAt: null,
    lastActiveAt: null,
    createdById: "user",
  };
  m.provider.kind = "ec2";
  m.provider.listServers.mockResolvedValue([]);
  m.provision.mockResolvedValue({
    recordId: "record",
    server: { id: "i-1", ipv4: "1.2.3.4" },
    ports: { xmlrpc_port: 5000, fm_port: 3300 },
    credentials: { superadmin_password: "sa", filemanager_password: "fm" },
  });
  m.serverCreate.mockResolvedValue({ id: "panel" });
  m.serverDelete.mockResolvedValue({ count: 1 });
  m.status.mockResolvedValue({ isConnected: true });
  m.apply.mockResolvedValue([]);
  m.notify.mockResolvedValue({});
});

describe("creating the machine", () => {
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
      panelServerId: "panel",
      leaseUntil: null,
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
    m.provider.listServers.mockResolvedValue([
      { id: "i-old", name: "match-cup-old" },
      { id: "i-other", name: "somebody-elses" },
    ]);
    await runMatchEventTick();
    expect(m.destroy.mock.calls).toEqual([["project", m.provider, "i-old"]]);
    expect(m.destroy.mock.invocationCallOrder[0]).toBeLessThan(
      m.provision.mock.invocationCallOrder[0],
    );
  });

  it("retries, then fails, deletes leftovers and tells the planner once", async () => {
    m.provision.mockRejectedValue(new Error("no capacity"));
    await runMatchEventTick();
    expect(m.event).toMatchObject({ status: "creating", attempts: 1 });
    await runMatchEventTick();
    await runMatchEventTick();
    expect(m.event.status).toBe("failed");
    expect(m.event.note).toMatch(/no capacity/i);
    expect(messages()).toEqual(["Match server Cup could not be created"]);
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
    await runMatchEventTick();
    expect(m.event.status).toBe("ready");
    expect(messages()).toEqual(["Match server Cup needs attention"]);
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
    m.activity.mockResolvedValue("idle");
    await runMatchEventTick();
    expect(m.serverDelete).toHaveBeenCalledOnce();
    expect(m.destroy).toHaveBeenCalledWith("project", m.provider, "i-1");
    expect(m.event).toMatchObject({ status: "done", joinPassword: null });
  });

  it("keeps it while players are on, but never past the overtime limit", async () => {
    m.activity.mockResolvedValue("busy");
    await runMatchEventTick();
    expect(m.destroy).not.toHaveBeenCalled();
    m.event.endsAt = at(-61);
    await runMatchEventTick();
    expect(m.destroy).toHaveBeenCalledOnce();
  });

  it("keeps trying when the provider refuses, and warns only once", async () => {
    m.activity.mockResolvedValue("idle");
    m.destroy.mockRejectedValue(new Error("api down"));
    await runMatchEventTick();
    await runMatchEventTick();
    expect(m.event.status).toBe("deleting");
    expect(m.event.note).toMatch(/still cost money/);
    expect(messages()).toEqual(["Match server Cup could not be deleted"]);
    m.destroy.mockResolvedValue(undefined);
    await runMatchEventTick();
    expect(m.event).toMatchObject({ status: "done", note: null });
  });

  it("finishes when somebody already deleted the Hetzner server", async () => {
    m.provider.kind = "hetzner";
    m.provider.getServer.mockResolvedValue(null);
    m.activity.mockResolvedValue("idle");
    await runMatchEventTick();
    expect(m.destroy).not.toHaveBeenCalled();
    expect(m.event.status).toBe("done");
  });
});
