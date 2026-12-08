import {
  DEFAULT_WATCHDOG_SETTINGS,
  type WatchdogSettings,
} from "@tmcontrolpanel/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  withAuth: vi.fn(),
  findServer: vi.fn(),
  findProject: vi.fn(),
  findWatchdog: vi.fn(),
  upsert: vi.fn(),
  audit: vi.fn(),
  publish: vi.fn(),
  getServer: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ withAuth: mocks.withAuth }));
vi.mock("@/lib/dbclient", () => {
  const tx = {
    serverWatchdogs: { upsert: mocks.upsert },
    auditLogs: { create: mocks.audit },
  };
  return {
    getClient: () => ({
      servers: { findFirst: mocks.findServer },
      cloudProjects: { findFirst: mocks.findProject },
      serverWatchdogs: { findUnique: mocks.findWatchdog },
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    }),
  };
});
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn() },
  getLogger: () => ({ error: vi.fn(), info: vi.fn(), warn: vi.fn() }),
}));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/gbx-service", () => ({ publishServerEvent: mocks.publish }));
vi.mock("@/lib/cloud/registry", () => ({
  getCloudProvider: async () => ({ getServer: mocks.getServer }),
}));

import { saveServerWatchdog } from "@/actions/database/watchdog";

const serverId = "server-a";
const restart: WatchdogSettings = {
  ...DEFAULT_WATCHDOG_SETTINGS,
  enabled: true,
  action: "restart",
  hetznerProjectId: "project-a",
  cloudServerId: "42",
  tmServerNumber: 1,
};

function signIn(projects: { id: string; role: "Admin" | "Moderator" }[] = []) {
  mocks.withAuth.mockResolvedValue({
    user: {
      id: "user-a",
      login: "user-a",
      displayName: "User A",
      admin: false,
      permissions: [],
      servers: [{ id: serverId, name: "A", role: "Admin" }],
      groups: [],
      adminGroups: [],
      projects: projects.map((p) => ({ ...p, name: p.id })),
    },
  });
}

describe("saveServerWatchdog Hetzner rule", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signIn();
    mocks.findServer.mockResolvedValue({ id: serverId });
    mocks.findProject.mockResolvedValue({ id: "project-a" });
    mocks.getServer.mockResolvedValue({ id: "machine-a" });
    mocks.findWatchdog.mockResolvedValue(null);
    mocks.upsert.mockImplementation(({ update }) => update);
  });

  async function expectRejected(input: WatchdogSettings) {
    const result = await saveServerWatchdog(serverId, input);
    expect(result.error).toBeTruthy();
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.publish).not.toHaveBeenCalled();
  }

  it("lets a server admin save notify without Hetzner rights", async () => {
    const result = await saveServerWatchdog(serverId, {
      ...restart,
      action: "notify",
    });
    expect(result.error).toBeUndefined();
    expect(mocks.publish).toHaveBeenCalledWith({
      type: "server.watchdog.updated",
      serverId,
    });
    expect(mocks.audit).toHaveBeenCalled();
  });

  it("rejects a recovery action without Hetzner admin rights", async () => {
    await expectRejected(restart);
    signIn([{ id: "project-a", role: "Moderator" }]);
    await expectRejected(restart);
    signIn([{ id: "project-b", role: "Admin" }]);
    await expectRejected(restart);
  });

  it("allows a Hetzner project admin", async () => {
    signIn([{ id: "project-a", role: "Admin" }]);
    const result = await saveServerWatchdog(serverId, restart);
    expect(result.error).toBeUndefined();
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          hetznerServerId: 42,
          cloudServerId: "42",
        }),
        update: expect.objectContaining({
          hetznerServerId: 42,
          cloudServerId: "42",
        }),
      }),
    );
  });

  it("rejects a missing or deleted project", async () => {
    signIn([{ id: "project-a", role: "Admin" }]);
    mocks.findProject.mockResolvedValue(null);
    await expectRejected(restart);
  });

  it("lets thresholds change while the approved target stays", async () => {
    mocks.findWatchdog.mockResolvedValue(restart);
    const result = await saveServerWatchdog(serverId, {
      ...restart,
      maxAttempts: 5,
    });
    expect(result.error).toBeUndefined();
  });

  it.each([
    { cloudServerId: "43" },
    { tmServerNumber: 2 },
    { action: "powercycle" as const },
  ])("requires Hetzner rights to change %o", async (change) => {
    mocks.findWatchdog.mockResolvedValue(restart);
    await expectRejected({ ...restart, ...change });
  });

  it("rejects a non-numeric Hetzner target", async () => {
    signIn([{ id: "project-a", role: "Admin" }]);
    await expectRejected({ ...restart, cloudServerId: "machine-a" });
    expect(mocks.getServer).not.toHaveBeenCalled();
  });

  it("does not trust a target stored with notify", async () => {
    mocks.findWatchdog.mockResolvedValue({ ...restart, action: "notify" });
    await expectRejected(restart);
  });

  describe("cloud provider targets", () => {
    const cloudRestart: WatchdogSettings = {
      ...restart,
      cloudServerId: "machine-a",
      tmServerNumber: 0,
    };

    beforeEach(() => {
      signIn([{ id: "project-a", role: "Admin" }]);
      mocks.findProject.mockResolvedValue({
        id: "project-a",
        provider: "lightsail",
      });
    });

    it("clears the Hetzner target and accepts stack zero", async () => {
      const result = await saveServerWatchdog(serverId, cloudRestart);
      expect(result.error).toBeUndefined();
      expect(mocks.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            hetznerServerId: null,
            cloudServerId: "machine-a",
            tmServerNumber: 0,
          }),
          update: expect.objectContaining({
            hetznerServerId: null,
            cloudServerId: "machine-a",
            tmServerNumber: 0,
          }),
        }),
      );
    });

    it("rejects a missing cloud target", async () => {
      await expectRejected({ ...cloudRestart, cloudServerId: null });
    });

    it("rejects a cloud target absent from the project", async () => {
      mocks.getServer.mockResolvedValue(null);
      await expectRejected(cloudRestart);
    });
  });
});
