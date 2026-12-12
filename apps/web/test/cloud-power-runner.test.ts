import {
  applyCloudPower,
  machineActivity,
  runPowerTick,
  startMachine,
  stopMachineOnPurpose,
} from "@/actions/cloud/server-only/power";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  linked: vi.fn(),
  status: vi.fn(),
  snapshot: vi.fn(),
  disconnect: vi.fn(),
  reconnect: vi.fn(),
  emitEvent: vi.fn(),
  updateMany: vi.fn(),
  schedules: vi.fn(),
  updateSchedule: vi.fn(),
  provider: vi.fn(),
  audit: vi.fn(),
  warn: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    servers: { findMany: m.linked },
    cloudServers: { updateMany: m.updateMany },
    cloudPowerSchedules: { findMany: m.schedules, update: m.updateSchedule },
  }),
}));
vi.mock("@/lib/gbx-service", () => ({
  gbxService: {
    serverStatus: m.status,
    liveSnapshot: m.snapshot,
    disconnect: m.disconnect,
    reconnect: m.reconnect,
    emitEvent: m.emitEvent,
  },
}));
vi.mock("@/lib/cloud/registry", () => ({ getCloudProvider: m.provider }));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: m.audit,
}));
vi.mock("@/lib/logger", () => ({ logger: { warn: m.warn } }));

const server = {
  id: "external-1",
  name: "machine",
  ipv4: "1.2.3.4",
  privateIpv4: null,
  serverType: "small",
  location: "fsn1",
  status: "running" as const,
  tags: {},
  createdAt: "2026-01-01T00:00:00Z",
};
const linked = [{ id: "panel-1" }];
const schedule = {
  enabled: true,
  timezone: "UTC",
  windows: [],
  idleStopMinutes: 0,
  scheduleState: null,
  lastActiveAt: null,
  cloudServerId: "row-1",
  cloudServer: { projectId: "project-1", externalId: "external-1" },
};

beforeEach(() => {
  vi.clearAllMocks();
  m.linked.mockResolvedValue(linked);
  m.status.mockResolvedValue({ isConnected: true });
  m.snapshot.mockResolvedValue({ activePlayers: [] });
  m.disconnect.mockResolvedValue(undefined);
  m.reconnect.mockResolvedValue(undefined);
  m.emitEvent.mockResolvedValue(null);
  m.updateMany.mockResolvedValue({ count: 1 });
  m.schedules.mockResolvedValue([]);
  m.updateSchedule.mockResolvedValue({});
  m.audit.mockResolvedValue(undefined);
  m.provider.mockResolvedValue({
    capabilities: { schedules: true },
    getServer: vi.fn().mockResolvedValue(server),
    powerOff: vi.fn(),
    powerOn: vi.fn(),
  });
});

describe("cloud power runner", () => {
  it("classifies no links, disconnected servers, players, and unreachable servers", async () => {
    m.linked.mockResolvedValueOnce([]);
    expect(await machineActivity(server)).toBe("idle");
    m.status.mockResolvedValueOnce({ isConnected: false });
    expect(await machineActivity(server)).toBe("idle");
    m.snapshot.mockResolvedValueOnce({ activePlayers: [{ login: "p" }] });
    expect(await machineActivity(server)).toBe("busy");
    m.snapshot.mockRejectedValueOnce(new Error("unreachable"));
    expect(await machineActivity(server)).toBe("unknown");
    m.status.mockRejectedValueOnce(new Error("failed"));
    expect(await machineActivity(server)).toBe("unknown");
  });

  it("disconnects and marks intentional stops before powering off; starts then reconnects", async () => {
    const provider = await m.provider("project-1");
    await stopMachineOnPurpose("project-1", provider, server);
    expect(m.disconnect).toHaveBeenCalledWith("panel-1");
    expect(m.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { stoppedOnPurposeAt: expect.any(Date) },
      }),
    );
    expect(provider.powerOff).toHaveBeenCalledWith(server.id);
    await startMachine("project-1", provider, server);
    expect(provider.powerOn).toHaveBeenCalledWith(server.id);
    expect(m.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: { stoppedOnPurposeAt: null } }),
    );
    expect(m.reconnect).toHaveBeenCalledWith("panel-1");
  });

  it("skips incapable providers and missing machines, executes and audits transitions, and persists state", async () => {
    m.schedules.mockResolvedValueOnce([
      schedule,
      {
        ...schedule,
        cloudServerId: "row-2",
        cloudServer: { projectId: "project-2", externalId: "missing" },
      },
    ]);
    m.provider.mockImplementation(async (id: string) =>
      id === "project-1"
        ? {
            capabilities: { schedules: true },
            getServer: vi.fn().mockResolvedValue({ ...server, status: "off" }),
            powerOn: vi.fn(),
          }
        : { capabilities: { schedules: false }, getServer: vi.fn() },
    );
    const count = await runPowerTick(new Date("2026-01-02T23:00:00Z"));
    expect(count).toBe(0);
    expect(m.updateSchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { scheduleState: null, lastActiveAt: null },
      }),
    );
  });

  it("continues after one schedule fails and updates the next machine", async () => {
    const transition = {
      ...schedule,
      windows: [{ day: 5, start: "22:00", stop: "23:59" }],
      scheduleState: "off",
    };
    m.schedules.mockResolvedValue([
      transition,
      {
        ...transition,
        cloudServerId: "row-2",
        cloudServer: { projectId: "project-2", externalId: "external-1" },
      },
    ]);
    const first = {
      capabilities: { schedules: true },
      getServer: vi.fn().mockRejectedValue(new Error("bad machine")),
    };
    const powerOn = vi.fn();
    const second = {
      capabilities: { schedules: true },
      getServer: vi.fn().mockResolvedValue({ ...server, status: "off" }),
      powerOn,
    };
    m.provider.mockImplementation(async (id: string) =>
      id === "project-1" ? first : second,
    );
    const count = await runPowerTick(new Date("2026-01-02T23:00:00Z"));
    expect(count).toBe(1);
    expect(powerOn).toHaveBeenCalledWith(server.id);
    expect(m.warn).toHaveBeenCalled();
    expect(m.audit).toHaveBeenCalledWith(
      null,
      "project-2",
      "cloud.server.schedule",
      expect.objectContaining({ action: "start" }),
    );
    expect(m.updateSchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { cloudServerId: "row-2" },
        data: { scheduleState: "on", lastActiveAt: expect.any(Date) },
      }),
    );
  });

  it("publishes cloud.machine.state_changed to every linked server after a panel power action", async () => {
    m.linked.mockResolvedValue([{ id: "panel-1" }, { id: "panel-2" }]);
    await applyCloudPower("user-1", "project-1", "external-1", "off");
    expect(m.emitEvent).toHaveBeenCalledTimes(2);
    for (const id of ["panel-1", "panel-2"]) {
      expect(m.emitEvent).toHaveBeenCalledWith(id, {
        type: "cloud.machine.state_changed",
        data: {
          machineId: "external-1",
          machineName: "machine",
          action: "off",
          previousStatus: "running",
          status: "stopping",
          source: "panel",
        },
      });
    }
  });

  it("publishes nothing when the power action fails or no server is linked", async () => {
    const provider = await m.provider("project-1");
    provider.powerOff.mockRejectedValueOnce(new Error("provider down"));
    await expect(
      applyCloudPower("user-1", "project-1", "external-1", "off"),
    ).rejects.toThrow("provider down");
    expect(m.emitEvent).not.toHaveBeenCalled();

    m.linked.mockResolvedValue([]);
    await applyCloudPower("user-1", "project-1", "external-1", "off");
    expect(m.emitEvent).not.toHaveBeenCalled();
  });

  it("does not fail the power action when publishing fails", async () => {
    m.emitEvent.mockRejectedValue(new Error("service down"));
    await expect(
      applyCloudPower("user-1", "project-1", "external-1", "off"),
    ).resolves.toBeUndefined();
    expect(m.warn).toHaveBeenCalled();
  });

  it("marks scheduled transitions with the schedule source", async () => {
    m.schedules.mockResolvedValue([
      {
        ...schedule,
        windows: [{ day: 5, start: "22:00", stop: "23:59" }],
        scheduleState: "off",
      },
    ]);
    m.provider.mockResolvedValue({
      capabilities: { schedules: true },
      getServer: vi.fn().mockResolvedValue({ ...server, status: "off" }),
      powerOn: vi.fn(),
    });
    await runPowerTick(new Date("2026-01-02T23:00:00Z"));
    expect(m.emitEvent).toHaveBeenCalledWith("panel-1", {
      type: "cloud.machine.state_changed",
      data: expect.objectContaining({
        action: "on",
        status: "starting",
        source: "schedule",
      }),
    });
  });
});
