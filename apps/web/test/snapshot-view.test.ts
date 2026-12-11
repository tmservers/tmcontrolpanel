import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  versionFindMany: vi.fn(),
  findSnapshot: vi.fn(),
  storedManifest: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    serverSnapshots: { findFirst: mocks.findFirst },
    pluginVersions: { findMany: mocks.versionFindMany },
  }),
}));
// The session wrapper hands over an actor; permissions are checked by the actor helpers
vi.mock("@/lib/actor", () => ({
  actorFromSession: () => ({ userId: "user1" }),
  requirePermission: vi.fn(),
}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (_: string[], fn: () => Promise<unknown>) => ({
    data: await fn(),
  }),
}));
vi.mock("@/actions/database/server-only/snapshots", () => ({
  findSnapshot: mocks.findSnapshot,
  assertServerExists: vi.fn(),
  captureSnapshotData: vi.fn(),
  captureSnapshotPlugins: vi.fn(),
}));
vi.mock("@/services/plugins", () => ({ storedManifest: mocks.storedManifest }));

import { getServerSnapshot } from "@/services/database/snapshots";

describe("getServerSnapshot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFirst.mockResolvedValue({
      id: "snap1",
      name: "Cup",
      trigger: "manual",
      reason: null,
      createdAt: new Date(0),
      createdBy: { nickName: "", login: "abc" },
    });
    mocks.versionFindMany.mockResolvedValue([{ pluginId: "p1", manifest: {} }]);
    mocks.storedManifest.mockReturnValue({
      configSchema: {
        properties: {
          hook: { type: "string", secret: true },
          empty: { type: "string", secret: true },
          label: { type: "string" },
        },
      },
    });
    mocks.findSnapshot.mockResolvedValue({
      data: {
        version: 1,
        server: { name: "Server", refereePassword: "hunter2" },
        game: { script: "Trackmania/TM_Cup_Online.Script.txt", settings: {} },
        maps: [],
        plugins: [
          {
            pluginId: "p1",
            slug: "ecm",
            enabled: true,
            version: "1.0.0",
            config: { hook: "https://x", empty: "", label: "a", apiKey: "k" },
          },
        ],
      },
    });
  });

  it("hides schema secrets and secret-looking values", async () => {
    const { data } = await getServerSnapshot("server1", "snap1");
    expect(data!.createdBy).toBe("abc");
    expect(data!.data.server).toEqual({
      name: "Server",
      refereePassword: "[redacted]",
    });
    expect(data!.data.plugins[0].config).toEqual({
      hook: "[redacted]",
      empty: "",
      label: "a",
      apiKey: "[redacted]",
    });
    expect(JSON.stringify(data)).not.toMatch(/hunter2|https:\/\/x|"k"/);
  });

  it("rejects snapshots of other servers", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await expect(getServerSnapshot("server1", "snap1")).rejects.toThrow(
      "Snapshot not found",
    );
  });
});
