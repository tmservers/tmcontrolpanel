import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  findFirst: vi.fn(),
  findManySnapshots: vi.fn(),
  deleteMany: vi.fn(),
  updateMany: vi.fn(),
  pluginFindMany: vi.fn(),
  pluginUpdate: vi.fn(),
  serverFindFirst: vi.fn(),
  call: vi.fn(),
  addMaps: vi.fn(),
  removeMaps: vi.fn(),
  reorderMaps: vi.fn(),
  setScriptName: vi.fn(),
  setScriptSettings: vi.fn(),
  publish: vi.fn(),
  readSettings: vi.fn(),
  saveSettings: vi.fn(),
  audit: vi.fn(),
  permission: vi.fn(),
  storedManifest: vi.fn(),
  warn: vi.fn(),
  mapList: [] as { FileName: string; UId: string; Name: string }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({
  getLogger: () => ({ warn: mocks.warn, info: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    serverSnapshots: {
      create: mocks.create,
      findFirst: mocks.findFirst,
      findMany: mocks.findManySnapshots,
      deleteMany: mocks.deleteMany,
      updateMany: mocks.updateMany,
    },
    serverPlugins: {
      findMany: mocks.pluginFindMany,
      update: mocks.pluginUpdate,
    },
    servers: { findFirst: mocks.serverFindFirst },
  }),
}));
vi.mock("@/lib/gbx-service", () => ({
  gbxService: {
    addMaps: mocks.addMaps,
    removeMaps: mocks.removeMaps,
    reorderMaps: mocks.reorderMaps,
    setScriptName: mocks.setScriptName,
    setScriptSettings: mocks.setScriptSettings,
  },
  getGbxClient: () => ({ call: mocks.call }),
  publishServerEvent: mocks.publish,
}));
vi.mock("@/services/gbx/server", () => ({
  readServerSettings: mocks.readSettings,
}));
vi.mock("@/actions/gbx/server-only/server", () => ({
  saveServerSettingsAs: mocks.saveSettings,
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: mocks.audit,
}));
vi.mock("@/services/plugins", () => ({ storedManifest: mocks.storedManifest }));
vi.mock("@/lib/actor", () => ({
  requirePermission: mocks.permission,
}));

import {
  applySnapshotData,
  autoSnapshot,
  cloneSnapshotAs,
  deleteSnapshotAs,
  parseSnapshotData,
  restoreSnapshotAs,
} from "@/actions/database/server-only/snapshots";
import { MAX_AUTO_SNAPSHOTS } from "@tmcontrolpanel/shared";

const actor = { userId: "user-a", login: "user-a" } as never;
const settings = {
  defaultOptions: {
    Name: "Current",
    Comment: "current comment",
    Password: "current-password",
    PasswordForSpectator: "spectator-password",
    NextCallVoteTimeOut: 10,
    CallVoteRatio: 50,
    HideServer: 0,
    KeepPlayerSlots: true,
    AutoSaveReplays: true,
    DisableHorns: false,
    DisableServiceAnnounces: false,
  },
  allowMapDownload: true,
  downloadRate: 1,
  uploadRate: 1,
  profileSkins: false,
};
const map = (file: string) => ({ file, uid: file, name: file });
const data = (overrides = {}) => ({
  version: 1 as const,
  server: {},
  game: { script: "Script", settings: {} },
  maps: [],
  plugins: [],
  ...overrides,
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.mapList = [];
  mocks.permission.mockImplementation(
    (_actor: unknown, _permission: unknown, serverId: string) => {
      if (serverId === "denied") throw new Error("Forbidden");
    },
  );
  mocks.create.mockResolvedValue({
    id: "snapshot-a",
    name: "Snapshot",
    createdAt: new Date(),
  });
  mocks.findFirst.mockResolvedValue({
    id: "snapshot-a",
    name: "Snapshot",
    data: data(),
  });
  mocks.findManySnapshots.mockResolvedValue([]);
  mocks.updateMany.mockResolvedValue({ count: 1 });
  mocks.pluginFindMany.mockResolvedValue([]);
  mocks.pluginUpdate.mockResolvedValue({});
  mocks.serverFindFirst.mockResolvedValue({ id: "server-a" });
  mocks.call.mockImplementation(async (method: string) => {
    if (method === "GetScriptName") return { CurrentValue: "Script" };
    if (method === "GetModeScriptSettings") return {};
    if (method === "GetMapList") return mocks.mapList;
  });
  mocks.addMaps.mockImplementation(
    async (_serverId: string, files: string[]) => {
      mocks.mapList = [
        ...mocks.mapList,
        ...files.map((file) => ({ FileName: file, UId: file, Name: file })),
      ];
      return { count: files.length };
    },
  );
  mocks.removeMaps.mockImplementation(
    async (_serverId: string, files: string[]) => {
      mocks.mapList = mocks.mapList.filter(
        (item) => !files.includes(item.FileName),
      );
    },
  );
  mocks.readSettings.mockResolvedValue(settings);
  mocks.saveSettings.mockResolvedValue(undefined);
  mocks.storedManifest.mockReturnValue(null);
});

describe("snapshot action helpers", () => {
  it("parses valid snapshot data and rejects invalid data", () => {
    expect(parseSnapshotData(data())).toEqual(data());
    expect(() => parseSnapshotData({})).toThrowError(
      "This snapshot was saved in a format this panel can't read",
    );
  });

  it("adds, removes, then reorders maps to the surviving snapshot order", async () => {
    mocks.mapList = ["keep", "extra"].map((file) => ({
      FileName: file,
      UId: file,
      Name: file,
    }));
    mocks.reorderMaps.mockImplementation(
      async (_id: string, order: string[]) => {
        mocks.mapList.sort(
          (a, b) => order.indexOf(a.FileName) - order.indexOf(b.FileName),
        );
      },
    );
    const warnings = await applySnapshotData(
      actor,
      "server-a",
      data({ maps: [map("new"), map("keep"), map("missing")] }),
      ["maps"],
    );
    expect(mocks.addMaps).toHaveBeenCalledWith("server-a", ["new", "missing"]);
    expect(mocks.removeMaps).toHaveBeenCalledWith("server-a", ["extra"]);
    expect(mocks.addMaps.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.removeMaps.mock.invocationCallOrder[0],
    );
    expect(mocks.reorderMaps).toHaveBeenCalledWith("server-a", [
      "new",
      "keep",
      "missing",
    ]);
    expect(warnings).toEqual([]);
  });

  it("warns when addMaps adds fewer maps than requested", async () => {
    mocks.addMaps.mockResolvedValue({ count: 1 });
    const warnings = await applySnapshotData(
      actor,
      "server-a",
      data({ maps: [map("a"), map("b")] }),
      ["maps"],
    );
    expect(warnings).toContain(
      "1 maps could not be added; their files may be missing on this server",
    );
  });

  it("restores only known settings for the running script", async () => {
    mocks.call.mockImplementation(async (method: string) =>
      method === "GetScriptName"
        ? { CurrentValue: "Script" }
        : method === "GetModeScriptSettings"
          ? { Known: 1 }
          : [],
    );
    const warnings = await applySnapshotData(
      actor,
      "server-a",
      data({ game: { script: "Script", settings: { Known: 2, Unknown: 3 } } }),
      ["game"],
    );
    expect(mocks.setScriptSettings).toHaveBeenCalledWith("server-a", {
      Known: 2,
    });
    expect(warnings).toContain(
      "1 mode settings are unknown to the running script",
    );
  });

  it("changes a different script without applying settings", async () => {
    mocks.call.mockResolvedValue({ CurrentValue: "Other" });
    const warnings = await applySnapshotData(
      actor,
      "server-a",
      data({ game: { script: "Target", settings: { Key: true } } }),
      ["game"],
    );
    expect(mocks.setScriptName).toHaveBeenCalledWith("server-a", "Target");
    expect(mocks.setScriptSettings).not.toHaveBeenCalled();
    expect(warnings).toHaveLength(1);
  });

  it("overlays server settings while preserving target passwords", async () => {
    await applySnapshotData(
      actor,
      "server-a",
      data({
        server: {
          Name: "Snapshot name",
          Comment: "snapshot comment",
          allowMapDownload: false,
        },
      }),
      ["server"],
    );
    expect(mocks.saveSettings).toHaveBeenCalledWith(
      actor,
      "server-a",
      expect.objectContaining({
        defaultOptions: expect.objectContaining({
          Name: "Snapshot name",
          Password: "current-password",
          PasswordForSpectator: "spectator-password",
        }),
        allowMapDownload: false,
      }),
    );
  });

  it("disables absent plugins and warns about missing or invalid plugin configs", async () => {
    mocks.pluginFindMany.mockResolvedValue([
      {
        pluginId: "disabled",
        enabled: true,
        plugin: { name: "Disabled plugin" },
        version: { manifest: {}, yanked: false },
      },
      {
        pluginId: "configured",
        enabled: false,
        plugin: { name: "Configured" },
        version: { manifest: {}, yanked: false },
      },
    ]);
    mocks.storedManifest.mockReturnValue({
      configSchema: {
        type: "object",
        properties: { count: { type: "integer", title: "Count" } },
      },
    });
    const warnings = await applySnapshotData(
      actor,
      "server-a",
      data({
        plugins: [
          {
            pluginId: "configured",
            slug: "configured",
            enabled: true,
            version: "1",
            config: { count: "invalid" },
          },
          {
            pluginId: "missing",
            slug: "missing",
            enabled: true,
            version: null,
            config: null,
          },
        ],
      }),
      ["plugins"],
    );
    expect(mocks.pluginUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          serverId_pluginId: { serverId: "server-a", pluginId: "disabled" },
        },
        data: { enabled: false },
      }),
    );
    expect(warnings).toContain(
      "Disabled plugin was not in the snapshot and is now disabled",
    );
    expect(warnings).toContain("missing is not installed on this server");
    expect(warnings).toContain(
      "configured's settings don't fit the installed version and were kept",
    );
    expect(mocks.publish).toHaveBeenCalledWith({
      type: "server.plugins.updated",
      serverId: "server-a",
    });
  });

  it("leaves unselected sections untouched and continues after a section error", async () => {
    mocks.readSettings.mockRejectedValue(new Error("read failed"));
    mocks.call.mockImplementation(async (method: string) =>
      method === "GetScriptName"
        ? { CurrentValue: "Script" }
        : method === "GetModeScriptSettings"
          ? { Known: true }
          : [],
    );
    const warnings = await applySnapshotData(
      actor,
      "server-a",
      data({ game: { script: "Script", settings: { Known: false } } }),
      ["server", "game"],
    );
    expect(warnings).toEqual(["server: Read failed"]);
    expect(mocks.setScriptSettings).toHaveBeenCalledWith("server-a", {
      Known: false,
    });
    expect(mocks.pluginFindMany).not.toHaveBeenCalled();
    expect(mocks.addMaps).not.toHaveBeenCalled();
  });

  it("takes a forced auto snapshot before restoring and reports missing snapshots", async () => {
    await restoreSnapshotAs(actor, "server-a", "snapshot-a", []);
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          trigger: "auto",
          reason: "server.snapshots.restore",
        }),
      }),
    );
    mocks.findFirst.mockResolvedValue(null);
    await expect(
      restoreSnapshotAs(actor, "server-a", "gone", []),
    ).rejects.toMatchObject({ name: "NotFound" });
  });

  it("rejects same-server clones and requires permission on the target", async () => {
    await expect(
      cloneSnapshotAs(actor, "server-a", "snapshot-a", "server-a", []),
    ).rejects.toMatchObject({ name: "ValidationError" });
    mocks.permission.mockImplementation(
      (_actor: unknown, _permission: unknown, serverId: string) => {
        if (serverId === "denied") throw new Error("Forbidden");
      },
    );
    await expect(
      cloneSnapshotAs(actor, "server-a", "snapshot-a", "denied", []),
    ).rejects.toThrow("Forbidden");
  });

  it("skips recent auto snapshots, prunes excess records, and swallows capture errors", async () => {
    mocks.findFirst.mockResolvedValue({ id: "recent" });
    await autoSnapshot("server-a", "user-a", "reason");
    expect(mocks.create).not.toHaveBeenCalled();
    mocks.findFirst.mockResolvedValue(null);
    mocks.findManySnapshots.mockResolvedValue(
      Array.from({ length: 2 }, (_, i) => ({ id: `stale-${i}` })),
    );
    await autoSnapshot("server-a", "user-a", "reason");
    expect(mocks.findManySnapshots).toHaveBeenCalledWith(
      expect.objectContaining({ skip: MAX_AUTO_SNAPSHOTS }),
    );
    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["stale-0", "stale-1"] } },
    });
    mocks.readSettings.mockRejectedValue(new Error("capture failed"));
    await expect(
      autoSnapshot("server-a", "user-a", "reason", true),
    ).resolves.toBeUndefined();
    expect(mocks.warn).toHaveBeenCalled();
  });

  it("soft deletes snapshots and reports snapshots that do not exist", async () => {
    await deleteSnapshotAs(actor, "server-a", "snapshot-a");
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "snapshot-a", serverId: "server-a", deletedAt: null },
      }),
    );
    mocks.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      deleteSnapshotAs(actor, "server-a", "missing"),
    ).rejects.toMatchObject({ name: "NotFound" });
  });
});
