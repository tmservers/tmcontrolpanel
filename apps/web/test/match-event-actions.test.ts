import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  session: { user: { id: "admin" } },
  event: { status: "scheduled", groupId: "group", loginId: "preferred" },
  logins: [] as {
    id: string;
    projectId: string;
    login: string;
    password: string;
    createdAt: Date;
  }[],
  busyEvents: [] as {
    id: string;
    startsAt: Date;
    endsAt: Date;
    leadMinutes: number;
    idleMinutes: number;
    maxOvertimeMinutes: number;
    login: { login: string } | null;
  }[],
  read: vi.fn(),
  update: vi.fn(),
  loginRead: vi.fn(),
  busyRead: vi.fn(),
  audit: vi.fn(),
  authorize: vi.fn(),
  checkLogin: vi.fn(),
  provider: {} as Record<string, unknown>,
  lock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    _r: string[],
    cb: (s: typeof m.session) => Promise<unknown>,
  ) => {
    try {
      return { data: await cb(m.session) };
    } catch (e) {
      return { error: (e as Error).message, code: (e as Error).name };
    }
  },
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    matchEvents: {
      findFirst: m.read,
      updateMany: m.update,
      findMany: m.busyRead,
    },
    matchServerLogins: { findMany: m.loginRead },
    matchSetups: { findFirst: async () => ({ id: "setup" }) },
  }),
}));
vi.mock("@/lib/redis", () => ({
  getRedisClient: async () => ({ set: async () => "OK", del: async () => 1 }),
}));
vi.mock("@/lib/cloud/registry", () => ({
  getCloudProvider: async () => m.provider,
}));
vi.mock("@/lib/server-credentials", () => ({
  requireServerCredentialsKey: vi.fn(),
  encryptServerPassword: (value: string) => `encrypted:${value}`,
  decryptServerPassword: (value: string) => value.slice("encrypted:".length),
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: m.audit,
}));
vi.mock("@/actions/cloud/server-only/panel-target", () => ({
  authorizePanelTarget: m.authorize,
}));
vi.mock("@/actions/cloud/server-only/match-setups", () => ({
  captureMatchSetup: vi.fn(),
}));
vi.mock("@/lib/api/nadeo", () => ({ checkDedicatedLogin: m.checkLogin }));

import { updateMatchEvent } from "@/actions/cloud/match-events";

const at = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const input = (overrides: Record<string, unknown> = {}) => ({
  name: "Updated Cup",
  setupId: "setup",
  serverType: "small",
  location: "eu",
  groupId: "group",
  includePlugins: true,
  allowFallback: false,
  startsAt: at(600).toISOString(),
  endsAt: at(660).toISOString(),
  leadMinutes: 20,
  idleMinutes: 15,
  maxOvertimeMinutes: 60,
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  m.event = { status: "scheduled", groupId: "group", loginId: "preferred" };
  m.logins = [
    {
      id: "older",
      projectId: "project",
      login: "older-login",
      password: "encrypted:pw",
      createdAt: new Date(0),
    },
    {
      id: "preferred",
      projectId: "project",
      login: "preferred-login",
      password: "encrypted:pw",
      createdAt: new Date(1),
    },
    {
      id: "other",
      projectId: "project",
      login: "other-login",
      password: "encrypted:pw",
      createdAt: new Date(2),
    },
  ];
  m.busyEvents = [];
  m.read.mockImplementation(async () => ({ ...m.event }));
  m.update.mockResolvedValue({ count: 1 });
  m.loginRead.mockImplementation(async () => m.logins);
  m.busyRead.mockImplementation(
    async ({ where }: { where: { id?: { not: string } } }) =>
      m.busyEvents.filter((e) => !where.id || e.id !== where.id.not),
  );
  m.audit.mockResolvedValue(undefined);
  m.authorize.mockResolvedValue(undefined);
  m.checkLogin.mockResolvedValue("accepted");
  m.provider = {
    capabilities: { create: true },
    listServerTypes: async () => [
      { id: "small", architecture: "x86", prices: [{ location: "eu" }] },
    ],
  };
});

describe("updateMatchEvent", () => {
  it("saves changed fields only for scheduled events and resets transient state", async () => {
    await updateMatchEvent("project", "event", input({ groupId: undefined }));
    expect(m.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "event", projectId: "project", status: "scheduled" },
        data: expect.objectContaining({
          name: "Updated Cup",
          setupId: "setup",
          groupId: null,
          serverType: "small",
          location: "eu",
          includePlugins: true,
          allowFallback: false,
          attempts: 0,
          note: null,
          leaseToken: null,
          leaseUntil: null,
        }),
      }),
    );
  });

  it("preserves, clears, or encrypts the password without auditing plaintext", async () => {
    await updateMatchEvent("project", "event", input());
    expect(m.update.mock.calls[0][0].data).not.toHaveProperty("joinPassword");
    await updateMatchEvent("project", "event", input({ joinPassword: "" }));
    expect(m.update.mock.calls[1][0].data.joinPassword).toBeNull();
    await updateMatchEvent(
      "project",
      "event",
      input({ joinPassword: "secret" }),
    );
    expect(m.update.mock.calls[2][0].data.joinPassword).toBe(
      "encrypted:secret",
    );
    expect(JSON.stringify(m.audit.mock.calls)).not.toContain("secret");
  });

  it("prefers its free login, excludes itself from busy events, switches when busy, and errors when full", async () => {
    await updateMatchEvent("project", "event", input());
    expect(m.update.mock.calls[0][0].data.loginId).toBe("preferred");
    expect(m.busyRead.mock.calls[0][0].where.id).toEqual({ not: "event" });
    m.busyEvents = [
      {
        id: "other-event",
        startsAt: at(599),
        endsAt: at(661),
        leadMinutes: 20,
        idleMinutes: 15,
        maxOvertimeMinutes: 60,
        login: { login: "preferred-login" },
      },
    ];
    await updateMatchEvent("project", "event", input());
    expect(m.update.mock.calls[1][0].data.loginId).toBe("older");
    m.busyEvents = m.logins.map((login) => ({
      id: login.id,
      startsAt: at(599),
      endsAt: at(661),
      leadMinutes: 20,
      idleMinutes: 15,
      maxOvertimeMinutes: 60,
      login: { login: login.login },
    }));
    expect(await updateMatchEvent("project", "event", input())).toMatchObject({
      code: "MatchLoginsBusy",
    });
  });

  it("rejects an event already started or a lost scheduled status race", async () => {
    m.event.status = "creating";
    expect(await updateMatchEvent("project", "event", input())).toMatchObject({
      code: "MatchEventNotScheduled",
    });
    expect(m.audit).not.toHaveBeenCalled();
    m.event.status = "scheduled";
    m.update.mockResolvedValue({ count: 0 });
    expect(await updateMatchEvent("project", "event", input())).toMatchObject({
      code: "MatchEventNotScheduled",
    });
    expect(m.audit).not.toHaveBeenCalled();
  });

  it("authorizes only a changed group and stops when authorization rejects", async () => {
    await updateMatchEvent("project", "event", input());
    expect(m.authorize).not.toHaveBeenCalled();
    await updateMatchEvent(
      "project",
      "event",
      input({ groupId: "other-group" }),
    );
    expect(m.authorize).toHaveBeenCalledOnce();
    m.authorize.mockRejectedValue(new Error("forbidden"));
    expect(
      await updateMatchEvent(
        "project",
        "event",
        input({ groupId: "third-group" }),
      ),
    ).toMatchObject({ error: "forbidden" });
    expect(m.update).toHaveBeenCalledTimes(2);
  });

  it("rejects a past end and a plan unavailable at the location", async () => {
    expect(
      await updateMatchEvent(
        "project",
        "event",
        input({ endsAt: at(-1).toISOString() }),
      ),
    ).toMatchObject({ code: "ValidationError" });
    m.provider.listServerTypes = async () => [
      { id: "small", architecture: "x86", prices: [{ location: "elsewhere" }] },
    ];
    expect(await updateMatchEvent("project", "event", input())).toMatchObject({
      code: "CloudServerTypeUnavailable",
    });
  });

  it("sets checkedAt only for an event starting soon", async () => {
    await updateMatchEvent("project", "event", input());
    expect(m.update.mock.calls[0][0].data.checkedAt).toBeNull();
    await updateMatchEvent(
      "project",
      "event",
      input({ startsAt: at(5).toISOString(), endsAt: at(65).toISOString() }),
    );
    expect(m.update.mock.calls[1][0].data.checkedAt).toBeInstanceOf(Date);
  });
});
