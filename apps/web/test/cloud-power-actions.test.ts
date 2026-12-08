import { saveCloudPowerSchedule } from "@/actions/cloud/power";
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  session: { user: { id: "admin" } },
  provider: vi.fn(),
  findFirst: vi.fn(),
  upsert: vi.fn(),
  audit: vi.fn(),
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
    cloudServers: { findFirst: m.findFirst },
    cloudPowerSchedules: { upsert: m.upsert },
  }),
}));
vi.mock("@/lib/cloud/registry", () => ({ getCloudProvider: m.provider }));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: m.audit,
}));
const input = {
  enabled: true,
  timezone: "UTC",
  windows: [{ day: 2, start: "10:00", stop: "11:00" }],
  idleStopMinutes: 0,
};
beforeEach(() => {
  vi.clearAllMocks();
  m.provider.mockResolvedValue({
    capabilities: { schedules: true },
    getServer: vi.fn().mockResolvedValue({ id: "machine" }),
  });
  m.findFirst.mockResolvedValue({ id: "db-machine" });
  m.upsert.mockResolvedValue({});
  m.audit.mockResolvedValue(undefined);
});
it("validates provider, machine, and schedule inputs before writing", async () => {
  m.provider.mockResolvedValueOnce({ capabilities: { schedules: false } });
  expect(
    (await saveCloudPowerSchedule("project-1", "machine", input)).code,
  ).toBe("CloudCapabilityUnsupported");
  m.provider.mockResolvedValueOnce({
    capabilities: { schedules: true },
    getServer: vi.fn().mockResolvedValue(null),
  });
  expect(
    (await saveCloudPowerSchedule("project-1", "machine", input)).code,
  ).toBe("CloudServerNotFound");
  m.findFirst.mockResolvedValueOnce(null);
  expect(
    (await saveCloudPowerSchedule("project-1", "machine", input)).code,
  ).toBe("CloudServerNotFound");
  expect(
    (
      await saveCloudPowerSchedule("project-1", "machine", {
        ...input,
        timezone: "bad-zone",
      })
    ).error,
  ).toBeTruthy();
  expect(m.upsert).not.toHaveBeenCalled();
});
it("upserts current schedule state and audits the saved configuration", async () => {
  vi.setSystemTime(new Date("2026-01-06T10:30:00Z"));
  try {
    await saveCloudPowerSchedule("project-1", "machine", input);
    expect(m.upsert).toHaveBeenCalledWith({
      where: { cloudServerId: "db-machine" },
      create: expect.objectContaining({
        scheduleState: "on",
        lastActiveAt: null,
      }),
      update: expect.objectContaining({
        scheduleState: "on",
        lastActiveAt: null,
      }),
    });
    expect(m.audit).toHaveBeenCalledWith(
      "admin",
      "project-1",
      "cloud.server.schedule.update",
      expect.objectContaining({ id: "machine", enabled: true }),
    );
  } finally {
    vi.useRealTimers();
  }
});
