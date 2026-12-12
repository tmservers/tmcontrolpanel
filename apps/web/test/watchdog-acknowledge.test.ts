import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findServer: vi.fn(),
  acknowledge: vi.fn(),
  audit: vi.fn(),
  events: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ withAuth: vi.fn() }));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    servers: { findFirst: mocks.findServer },
    watchdogEvents: { findMany: mocks.events },
    auditLogs: { create: mocks.audit },
  }),
}));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn() },
  getLogger: () => ({ error: vi.fn(), info: vi.fn(), warn: vi.fn() }),
}));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/gbx-service", () => ({
  gbxService: { acknowledgeWatchdog: mocks.acknowledge },
  publishServerEvent: vi.fn(),
}));

import { acknowledgeWatchdogAs } from "@/actions/database/server-only/watchdog";
import type { Actor } from "@/lib/actor";
import { getWatchdogEventsAs } from "@/services/database/watchdog";

const actorWith = (role: "Admin" | "Moderator" | null): Actor =>
  ({
    userId: "user-1",
    login: "user-1",
    displayName: "User",
    claims: {
      id: "user-1",
      login: "user-1",
      displayName: "User",
      admin: false,
      permissions: [],
      servers: role ? [{ id: "server-a", name: "A", role }] : [],
      groups: [],
      projects: [],
    },
  }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findServer.mockResolvedValue({ id: "server-a" });
});

describe("acknowledgeWatchdogAs", () => {
  it("acknowledges through the GBX service and audits it", async () => {
    mocks.acknowledge.mockResolvedValue({ state: "acknowledged" });
    await acknowledgeWatchdogAs(actorWith("Admin"), "server-a");
    expect(mocks.acknowledge).toHaveBeenCalledWith("server-a");
    expect(mocks.audit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "user-1",
        targetId: "server-a",
        action: "server.watchdog.acknowledge",
      }),
    });
  });

  it("does not audit a repeated acknowledgement", async () => {
    mocks.acknowledge.mockResolvedValue({ state: "already" });
    await acknowledgeWatchdogAs(actorWith("Admin"), "server-a");
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("fails when there is no ongoing incident", async () => {
    mocks.acknowledge.mockResolvedValue({ state: "none" });
    await expect(
      acknowledgeWatchdogAs(actorWith("Admin"), "server-a"),
    ).rejects.toMatchObject({ name: "NoWatchdogIncident" });
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("needs server admin rights and never reaches the service without them", async () => {
    for (const role of ["Moderator", null] as const) {
      await expect(
        acknowledgeWatchdogAs(actorWith(role), "server-a"),
      ).rejects.toMatchObject({ name: "Unauthorized" });
    }
    expect(mocks.acknowledge).not.toHaveBeenCalled();
  });

  it("does not acknowledge a deleted server", async () => {
    mocks.findServer.mockResolvedValue(null);
    await expect(
      acknowledgeWatchdogAs(actorWith("Admin"), "server-a"),
    ).rejects.toMatchObject({ name: "NotFound" });
    expect(mocks.acknowledge).not.toHaveBeenCalled();
  });
});

describe("getWatchdogEventsAs", () => {
  it("reads the stored history of the server, newest first", async () => {
    mocks.findServer.mockResolvedValue({ watchdog: { enabled: true } });
    mocks.events.mockResolvedValue([
      {
        id: "evt-1",
        type: "watchdog.unhealthy",
        data: { reason: "offline", detail: "Unreachable" },
        createdAt: new Date("2026-12-01T10:00:00.000Z"),
      },
    ]);
    const log = await getWatchdogEventsAs(actorWith("Admin"), "server-a", 5);
    expect(mocks.events).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { serverId: "server-a" },
        take: 5,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      }),
    );
    expect(log).toMatchObject({
      recorded: true,
      events: [
        {
          id: "evt-1",
          type: "watchdog.unhealthy",
          occurredAt: "2026-12-01T10:00:00.000Z",
          data: { reason: "offline" },
        },
      ],
    });
  });

  it("refuses callers without server admin rights", async () => {
    await expect(
      getWatchdogEventsAs(actorWith("Moderator"), "server-a", 5),
    ).rejects.toMatchObject({ name: "Unauthorized" });
    expect(mocks.events).not.toHaveBeenCalled();
  });
});
