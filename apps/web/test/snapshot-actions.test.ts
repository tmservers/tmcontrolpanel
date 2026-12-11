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
  pluginRowFindFirst: vi.fn(),
  versionFindFirst: vi.fn(),
  ensureMarketplaceVersion: vi.fn(),
  installVersion: vi.fn(),
  fmHealth: vi.fn(),
  listMapFiles: vi.fn(),
  listScripts: vi.fn(),
  redisSet: vi.fn(),
  redisEval: vi.fn(),
  readBytes: vi.fn(),
  upload: vi.fn(),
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
    plugins: { findFirst: mocks.pluginRowFindFirst },
    pluginVersions: { findFirst: mocks.versionFindFirst },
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
  MAX_AUDIT_ERROR_LENGTH: 191,
}));
vi.mock("@/services/plugins", () => ({ storedManifest: mocks.storedManifest }));
vi.mock("@/actions/server-only/plugins", () => ({
  ensureMarketplaceVersion: mocks.ensureMarketplaceVersion,
  installVersion: mocks.installVersion,
}));
vi.mock("@/lib/redis", () => ({
  getRedisClient: async () => ({ set: mocks.redisSet, eval: mocks.redisEval }),
  getKeySnapshotApply: (id: string) => `snapshots:apply:${id}`,
}));
vi.mock("@/lib/managers/file-manager", () => ({
  getFileManagerHealth: mocks.fmHealth,
}));
vi.mock("@/actions/filemanager/server-only/files", () => ({
  listMapFilesAs: mocks.listMapFiles,
  listModeScriptsAs: mocks.listScripts,
  readFileBytesAs: mocks.readBytes,
  uploadFilesAs: mocks.upload,
}));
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
  summarizeWarnings,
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
  mocks.redisSet.mockResolvedValue("OK");
  mocks.redisEval.mockResolvedValue(1);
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

  it("applies only the ticked maps and keeps unticked extras after the snapshot's maps", async () => {
    mocks.mapList = ["extra", "gone", "b", "a"].map((file) => ({
      FileName: file,
      UId: file,
      Name: file,
    }));
    mocks.reorderMaps.mockImplementation(
      async (_id: string, order: string[]) => {
        mocks.mapList.sort(
          (x, y) => order.indexOf(x.FileName) - order.indexOf(y.FileName),
        );
      },
    );
    await applySnapshotData(
      actor,
      "server-a",
      data({ maps: [map("a"), map("b"), map("new"), map("skipped")] }),
      ["maps"],
      { maps: { add: ["new"], remove: ["gone"], reorder: true } },
    );
    expect(mocks.addMaps).toHaveBeenCalledWith("server-a", ["new"]);
    expect(mocks.removeMaps).toHaveBeenCalledWith("server-a", ["gone"]);
    expect(mocks.reorderMaps).toHaveBeenCalledWith("server-a", [
      "a",
      "b",
      "new",
      "extra",
    ]);
  });

  it("leaves the order alone when the reorder is unticked", async () => {
    mocks.mapList = ["b", "a"].map((file) => ({
      FileName: file,
      UId: file,
      Name: file,
    }));
    await applySnapshotData(
      actor,
      "server-a",
      data({ maps: [map("a"), map("b")] }),
      ["maps"],
      { maps: { add: [], remove: [], reorder: false } },
    );
    expect(mocks.reorderMaps).not.toHaveBeenCalled();
  });

  it("copies map files the clone target lacks before adding them", async () => {
    mocks.findFirst.mockResolvedValue({
      id: "snapshot-a",
      name: "Snapshot",
      data: data({
        maps: [
          map("Have.Map.Gbx"),
          map("Sub\\New.Map.Gbx"),
          map("Bad.Map.Gbx"),
        ],
      }),
    });
    mocks.fmHealth.mockResolvedValue(true);
    mocks.listMapFiles.mockResolvedValue(["Have.Map.Gbx"]);
    mocks.readBytes.mockImplementation(async (_a, _s, path: string) => {
      if (path.includes("Bad")) throw new Error("File not found");
      return Buffer.from("gbx");
    });
    const { warnings } = await cloneSnapshotAs(
      actor,
      "server-a",
      "snapshot-a",
      "server-b",
      ["maps"],
    );
    expect(mocks.listMapFiles).toHaveBeenCalledWith(actor, "server-b");
    expect(mocks.readBytes).toHaveBeenCalledWith(
      actor,
      "server-a",
      "/UserData/Maps/Sub/New.Map.Gbx",
    );
    expect(mocks.readBytes).not.toHaveBeenCalledWith(
      actor,
      "server-a",
      "/UserData/Maps/Have.Map.Gbx",
    );
    const form = mocks.upload.mock.calls[0][2] as FormData;
    expect(mocks.upload.mock.calls[0][1]).toBe("server-b");
    expect((form.getAll("files")[0] as File).name).toBe("New.Map.Gbx");
    expect(form.getAll("paths[]")).toEqual(["/UserData/Maps/Sub"]);
    expect(mocks.upload.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.addMaps.mock.invocationCallOrder[0],
    );
    expect(warnings).toContain(
      "Map files that could not be copied from the snapshot's server: Bad.Map.Gbx",
    );
  });

  it("does not copy map files without a file manager or on a restore", async () => {
    mocks.fmHealth.mockResolvedValue(false);
    mocks.findFirst.mockResolvedValue({
      id: "snapshot-a",
      name: "Snapshot",
      data: data({ maps: [map("New.Map.Gbx")] }),
    });
    await cloneSnapshotAs(actor, "server-a", "snapshot-a", "server-b", [
      "maps",
    ]);
    mocks.fmHealth.mockResolvedValue(true);
    await restoreSnapshotAs(actor, "server-a", "snapshot-a", ["maps"]);
    expect(mocks.listMapFiles).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  const cloneMaps = (maps: ReturnType<typeof map>[], extra = {}) => {
    mocks.findFirst.mockResolvedValue({
      id: "snapshot-a",
      name: "Snapshot",
      data: data({ maps, ...extra }),
    });
    return cloneSnapshotAs(actor, "server-a", "snapshot-a", "server-b", [
      "maps",
    ]);
  };
  // reorderMaps re-reads files; `fixed` files load with their snapshot UID afterwards
  const reloadFixes = (fixed: Set<string>) =>
    mocks.reorderMaps.mockImplementation(
      async (_id: string, files: string[]) => {
        mocks.mapList = [
          ...mocks.mapList.filter((m) => !files.includes(m.FileName)),
          ...files.map((file) => ({
            FileName: file,
            UId: fixed.has(file) ? file : `stale-${file}`,
            Name: file,
          })),
        ];
      },
    );

  it("replaces a file holding another map with the snapshot's version", async () => {
    mocks.mapList = [
      { FileName: "Keep.Map.Gbx", UId: "Keep.Map.Gbx", Name: "Keep" },
      { FileName: "Swap.Map.Gbx", UId: "old-uid", Name: "Old" },
    ];
    mocks.fmHealth.mockResolvedValue(true);
    mocks.listMapFiles.mockResolvedValue(["Keep.Map.Gbx", "Swap.Map.Gbx"]);
    mocks.readBytes.mockResolvedValue(Buffer.from("gbx"));
    reloadFixes(new Set(["Swap.Map.Gbx"]));
    const { warnings } = await cloneMaps([
      map("Keep.Map.Gbx"),
      map("Swap.Map.Gbx"),
    ]);
    expect(mocks.readBytes).toHaveBeenCalledWith(
      actor,
      "server-a",
      "/UserData/Maps/Swap.Map.Gbx",
    );
    expect(mocks.reorderMaps).toHaveBeenCalledWith("server-b", [
      "Swap.Map.Gbx",
    ]);
    expect(mocks.audit).toHaveBeenCalledWith(
      "user-a",
      "server-b",
      "server.maps.maplist.reload",
      ["Swap.Map.Gbx"],
    );
    expect(mocks.mapList.find((m) => m.FileName === "Swap.Map.Gbx")?.UId).toBe(
      "Swap.Map.Gbx",
    );
    expect(warnings).toEqual([]);
  });

  it("copies over a stale file that was already on disk under the same name", async () => {
    mocks.mapList = [
      { FileName: "Keep.Map.Gbx", UId: "Keep.Map.Gbx", Name: "K" },
    ];
    mocks.fmHealth.mockResolvedValue(true);
    mocks.listMapFiles.mockResolvedValue(["Keep.Map.Gbx", "Old.Map.Gbx"]);
    mocks.readBytes.mockResolvedValue(Buffer.from("gbx"));
    mocks.addMaps.mockImplementation(async (_id: string, files: string[]) => {
      mocks.mapList.push(
        ...files.map((f) => ({ FileName: f, UId: `stale-${f}`, Name: f })),
      );
      return { count: files.length };
    });
    reloadFixes(new Set(["Old.Map.Gbx"]));
    const { warnings } = await cloneMaps([
      map("Keep.Map.Gbx"),
      map("Old.Map.Gbx"),
    ]);
    // Not copied up front because the name exists, then fixed after the UID check
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    expect(mocks.reorderMaps).toHaveBeenCalledWith("server-b", ["Old.Map.Gbx"]);
    expect(warnings).toEqual([]);
  });

  it("warns about replaced maps it cannot copy", async () => {
    mocks.mapList = [{ FileName: "Swap.Map.Gbx", UId: "old-uid", Name: "Old" }];
    mocks.fmHealth.mockResolvedValue(false);
    const { warnings } = await cloneMaps([map("Swap.Map.Gbx")]);
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(warnings).toEqual([
      "These map files hold a different map than in the snapshot: Swap.Map.Gbx. Give both servers a file manager to copy the snapshot's version.",
    ]);
  });

  it("keeps the current maps when none of the snapshot's maps could be added", async () => {
    mocks.mapList = [{ FileName: "Current.Map.Gbx", UId: "c", Name: "C" }];
    mocks.fmHealth.mockResolvedValue(false);
    mocks.addMaps.mockResolvedValue({ count: 0 });
    const { warnings } = await cloneMaps([map("Gone.Map.Gbx")]);
    expect(mocks.removeMaps).not.toHaveBeenCalled();
    expect(mocks.mapList.map((m) => m.FileName)).toEqual(["Current.Map.Gbx"]);
    expect(warnings).toContain(
      "None of the snapshot's maps could be added, so the current maps were kept",
    );
  });

  it("copies a custom mode script the target lacks, but not built-in ones", async () => {
    mocks.fmHealth.mockResolvedValue(true);
    mocks.readBytes.mockResolvedValue(Buffer.from("script"));
    mocks.listScripts.mockImplementation(async (_a: unknown, id: string) =>
      id === "server-a" ? ["BNL/TM_Cup_BNL.Script.txt"] : [],
    );
    let running = "Script";
    mocks.setScriptName.mockImplementation(async (_id: string, s: string) => {
      running = s;
    });
    mocks.call.mockImplementation(async (method: string) => {
      if (method === "GetScriptName") return { CurrentValue: running };
      if (method === "GetModeScriptSettings") return {};
      if (method === "GetMapList") return mocks.mapList;
    });
    mocks.findFirst.mockResolvedValue({
      id: "snapshot-a",
      name: "Snapshot",
      data: data({
        game: { script: "BNL/TM_Cup_BNL.Script.txt", settings: {} },
      }),
    });
    vi.useFakeTimers();
    const pending = cloneSnapshotAs(
      actor,
      "server-a",
      "snapshot-a",
      "server-b",
      ["game"],
    );
    await vi.advanceTimersByTimeAsync(2000);
    await pending;
    vi.useRealTimers();
    expect(mocks.readBytes).toHaveBeenCalledWith(
      actor,
      "server-a",
      "/UserData/Scripts/Modes/BNL/TM_Cup_BNL.Script.txt",
    );
    const form = mocks.upload.mock.calls[0][2] as FormData;
    expect(form.getAll("paths[]")).toEqual(["/UserData/Scripts/Modes/BNL"]);
    expect(mocks.upload.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.setScriptName.mock.invocationCallOrder[0],
    );

    vi.clearAllMocks();
    mocks.findFirst.mockResolvedValue({
      id: "snapshot-a",
      name: "Snapshot",
      data: data({
        game: {
          script: "Trackmania/TM_Rounds_Online.Script.txt",
          settings: {},
        },
      }),
    });
    vi.useFakeTimers();
    const builtIn = cloneSnapshotAs(
      actor,
      "server-a",
      "snapshot-a",
      "server-b",
      ["game"],
    );
    await vi.advanceTimersByTimeAsync(2000);
    await builtIn;
    vi.useRealTimers();
    expect(mocks.readBytes).not.toHaveBeenCalled();
  });

  it("refuses a second apply on the same server while one runs", async () => {
    mocks.redisSet.mockResolvedValue(null);
    await expect(
      cloneSnapshotAs(actor, "server-a", "snapshot-a", "server-b", ["maps"]),
    ).rejects.toThrow("A snapshot is already being applied to this server");
    await expect(
      restoreSnapshotAs(actor, "server-a", "snapshot-a", ["maps"]),
    ).rejects.toThrow("already being applied");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.call).not.toHaveBeenCalled();
    expect(mocks.redisSet).toHaveBeenCalledWith(
      "snapshots:apply:server-b",
      expect.any(String),
      "PX",
      expect.any(Number),
      "NX",
    );
  });

  it("releases only its own lock, even when a part fails", async () => {
    mocks.readSettings.mockRejectedValue(new Error("boom"));
    await restoreSnapshotAs(actor, "server-a", "snapshot-a", ["server"]);
    const token = mocks.redisSet.mock.calls[0][1];
    expect(mocks.redisEval).toHaveBeenCalledWith(
      expect.stringContaining("del"),
      1,
      "snapshots:apply:server-a",
      token,
    );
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

  it("switches the script, jumps to the first map, then applies the settings", async () => {
    vi.useFakeTimers();
    let script = "Other";
    const calls: string[] = [];
    mocks.call.mockImplementation(async (method: string, ...params) => {
      calls.push(method);
      if (method === "JumpToMapIndex") {
        expect(params).toEqual([0]);
        script = "Target";
      }
      if (method === "GetScriptName") return { CurrentValue: script };
      if (method === "GetModeScriptSettings") return { Key: false };
      return [];
    });
    const pending = applySnapshotData(
      actor,
      "server-a",
      data({ game: { script: "Target", settings: { Key: true } } }),
      ["game"],
    );
    await vi.advanceTimersByTimeAsync(2000);
    const warnings = await pending;
    vi.useRealTimers();
    expect(mocks.setScriptName).toHaveBeenCalledWith("server-a", "Target");
    expect(calls.indexOf("JumpToMapIndex")).toBeLessThan(
      calls.lastIndexOf("GetModeScriptSettings"),
    );
    expect(mocks.setScriptSettings).toHaveBeenCalledWith("server-a", {
      Key: true,
    });
    expect(warnings).toEqual([]);
  });

  it("restarts the map instead of jumping when the server is already on the first map", async () => {
    vi.useFakeTimers();
    let script = "Other";
    const calls: string[] = [];
    mocks.call.mockImplementation(async (method: string) => {
      calls.push(method);
      if (method === "GetCurrentMapIndex") return 0;
      if (method === "RestartMap") script = "Target";
      if (method === "GetScriptName") return { CurrentValue: script };
      if (method === "GetModeScriptSettings") return {};
      return [];
    });
    const pending = applySnapshotData(
      actor,
      "server-a",
      data({ game: { script: "Target", settings: {} } }),
      ["game"],
    );
    await vi.advanceTimersByTimeAsync(2000);
    const warnings = await pending;
    vi.useRealTimers();
    expect(calls).toContain("RestartMap");
    expect(calls).not.toContain("JumpToMapIndex");
    expect(mocks.audit).toHaveBeenCalledWith(
      "user-a",
      "server-a",
      "server.game.map.restart",
      0,
    );
    expect(warnings).toEqual([]);
  });

  it("keeps a section's own warnings but not its connection errors when it goes offline", async () => {
    mocks.mapList = [{ FileName: "a", UId: "a", Name: "a" }];
    const offline = Object.assign(new Error("Server is not connected"), {
      name: "ServerNotConnected",
    });
    mocks.addMaps.mockRejectedValue(offline);
    let reads = 0;
    mocks.call.mockImplementation(async (method: string) => {
      if (method === "GetMapList") {
        if (++reads > 1) throw offline;
        return mocks.mapList;
      }
    });
    const warnings = await applySnapshotData(
      actor,
      "server-a",
      data({ maps: [map("b")] }),
      ["maps"],
    );
    expect(warnings).toEqual([
      "The server is not connected, so these were not restored: Map list. Connect it and try again.",
    ]);
  });

  it("warns when the new script does not start in time", async () => {
    vi.useFakeTimers();
    mocks.call.mockImplementation(async (method: string) =>
      method === "GetScriptName" ? { CurrentValue: "Other" } : [],
    );
    const pending = applySnapshotData(
      actor,
      "server-a",
      data({ game: { script: "Target", settings: { Key: true } } }),
      ["game"],
    );
    await vi.advanceTimersByTimeAsync(61_000);
    const warnings = await pending;
    vi.useRealTimers();
    expect(mocks.setScriptSettings).not.toHaveBeenCalled();
    expect(warnings).toEqual([
      "The mode did not switch to Target in time; restore the mode settings again once it runs",
    ]);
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

  it("keeps a custom disabledCommands list through a snapshot round trip", async () => {
    mocks.readSettings.mockResolvedValue({
      ...settings,
      autoDisableCommands: false,
      disabledCommands: ["//skip", "/ping"],
    });
    await autoSnapshot("server-a", "user-a", "reason", true);
    const saved = mocks.create.mock.calls[0][0].data.data;
    expect(saved.server.disabledCommands).toBe("//skip /ping");

    await applySnapshotData(actor, "server-a", saved, ["server"]);
    expect(mocks.saveSettings).toHaveBeenCalledWith(
      actor,
      "server-a",
      expect.objectContaining({ disabledCommands: ["/ping", "//skip"] }),
    );
  });

  it("leaves disabledCommands out of a snapshot in automatic mode", async () => {
    mocks.readSettings.mockResolvedValue({
      ...settings,
      autoDisableCommands: true,
      disabledCommands: ["//skip"],
    });
    await autoSnapshot("server-a", "user-a", "reason", true);
    const saved = mocks.create.mock.calls[0][0].data.data;
    expect(saved.server).not.toHaveProperty("disabledCommands");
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
      "Plugins disabled because they are not in the snapshot: Disabled plugin",
    );
    expect(warnings).toContain(
      "Plugins that could not be installed: missing (no longer on this panel)",
    );
    expect(warnings).toContain(
      "configured's settings don't fit the installed version and were kept",
    );
    expect(mocks.publish).toHaveBeenCalledWith({
      type: "server.plugins.updated",
      serverId: "server-a",
    });
  });

  it("installs missing plugins regardless of capabilities and copies their state", async () => {
    const plugin = (slug: string, enabled: boolean) => ({
      pluginId: slug,
      slug,
      enabled,
      version: "1.0.0",
      config: { label: slug },
    });
    mocks.pluginFindMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      // installVersion creates rows enabled; the snapshot's flag must win
      {
        pluginId: "off",
        enabled: true,
        plugin: { name: "off" },
        version: { manifest: {}, yanked: false },
      },
      {
        pluginId: "on",
        enabled: true,
        plugin: { name: "on" },
        version: { manifest: {}, yanked: false },
      },
    ]);
    mocks.pluginRowFindFirst.mockImplementation(async ({ where }) =>
      where.id === "upload"
        ? { id: "upload", name: "upload", source: "upload", ownerId: "someone" }
        : {
            id: where.id,
            name: where.id,
            source: "marketplace",
            ownerId: null,
          },
    );
    mocks.ensureMarketplaceVersion.mockImplementation(async (slug) => ({
      pluginId: slug,
      versionId: `${slug}-v1`,
      capabilities: ["ui", "mode:control"],
    }));
    mocks.storedManifest.mockReturnValue(undefined);

    const warnings = await applySnapshotData(
      { userId: "user-a", login: "user-a", claims: { admin: false } } as never,
      "server-a",
      data({
        plugins: [
          plugin("off", false),
          plugin("on", true),
          plugin("upload", true),
        ],
      }),
      ["plugins"],
    );

    expect(mocks.installVersion).toHaveBeenCalledTimes(2);
    expect(mocks.installVersion).toHaveBeenCalledWith(
      expect.anything(),
      "server-a",
      {
        pluginId: "off",
        versionId: "off-v1",
        capabilities: ["ui", "mode:control"],
      },
      "server.plugins.install",
      expect.objectContaining({ slug: "off", source: "snapshot" }),
    );
    expect(mocks.pluginUpdate).toHaveBeenCalledWith({
      where: { serverId_pluginId: { serverId: "server-a", pluginId: "off" } },
      data: { enabled: false, config: { label: "off" } },
    });
    expect(mocks.pluginUpdate).toHaveBeenCalledWith({
      where: { serverId_pluginId: { serverId: "server-a", pluginId: "on" } },
      data: { enabled: true, config: { label: "on" } },
    });
    expect(warnings).toEqual([
      "Plugins that could not be installed: upload (uploaded by another user)",
    ]);
  });

  it("reports every section skipped for a disconnected server in one warning", async () => {
    const offline = Object.assign(new Error("Server is not connected"), {
      name: "ServerNotConnected",
    });
    mocks.readSettings.mockRejectedValue(offline);
    mocks.call.mockRejectedValue(offline);
    const warnings = await applySnapshotData(actor, "server-a", data(), [
      "server",
      "game",
    ]);
    expect(warnings).toEqual([
      "The server is not connected, so these were not restored: Server settings, Mode and mode settings. Connect it and try again.",
    ]);
  });

  it("shortens lists to fit the audit log instead of cutting the text", () => {
    const plugins = Array.from(
      { length: 13 },
      (_, i) => `plugin-number-${i + 1}`,
    );
    const summary = summarizeWarnings([
      {
        text: "The server is not connected, so these were not restored",
        items: ["Server settings", "Mode and mode settings", "Map list"],
        hint: "Connect it and try again.",
      },
      {
        text: "Plugins skipped because they are not installed on this server",
        items: plugins,
      },
    ])!;
    expect(summary.length).toBeLessThanOrEqual(191);
    expect(summary).not.toContain("…");
    expect(summary).not.toContain("try again");
    expect(summary).toMatch(/: plugin-number-1 and 12 more$/);
    expect(summary).toContain("not restored: Server settings and 2 more;");
  });

  it("keeps short warnings whole and drops trailing ones when lists can't shrink", () => {
    expect(summarizeWarnings([])).toBeUndefined();
    expect(summarizeWarnings([{ text: "Short", items: ["a", "b"] }])).toBe(
      "Short: a, b",
    );
    const many = Array.from({ length: 12 }, (_, i) => ({
      text: `Warning number ${i + 1} about something that went wrong`,
    }));
    const summary = summarizeWarnings(many)!;
    expect(summary.length).toBeLessThanOrEqual(191);
    expect(summary).toMatch(/; \d+ more warnings$/);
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
    expect(warnings).toEqual([
      "Server settings could not be restored: Read failed",
    ]);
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
    ).resolves.toBeNull();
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
