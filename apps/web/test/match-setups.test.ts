import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  capture: vi.fn(),
  apply: vi.fn(),
  read: vi.fn(),
  upload: vi.fn(),
  list: vi.fn(),
  permission: vi.fn(),
  setupCreate: vi.fn(),
  setupDelete: vi.fn(),
  setupFind: vi.fn(),
  fileCreate: vi.fn(),
  fileFind: vi.fn(),
  maps: vi.fn(),
  call: vi.fn(),
  multicall: vi.fn(),
  theme: vi.fn(),
  saveTheme: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/actor", () => ({ requirePermission: m.permission }));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    matchSetups: {
      create: m.setupCreate,
      deleteMany: m.setupDelete,
      findUnique: m.setupFind,
    },
    matchSetupFiles: { create: m.fileCreate, findMany: m.fileFind },
  }),
}));
vi.mock("@/services/filemanager", () => ({ listDirectoryAs: m.list }));
vi.mock("@/actions/filemanager/server-only/files", () => ({
  readFileBytesAs: m.read,
  uploadFilesAs: m.upload,
}));
vi.mock("@/actions/database/server-only/snapshots", () => ({
  captureSnapshotData: m.capture,
  applySnapshotData: m.apply,
  parseSnapshotData: (data: unknown) => structuredClone(data),
  readMapList: m.maps,
}));
vi.mock("@/lib/gbx-service", () => ({
  getGbxClient: () => ({ call: m.call, multicall: m.multicall }),
}));
vi.mock("@/services/database/themes", () => ({ readServerTheme: m.theme }));
vi.mock("@/actions/database/server-only/themes", () => ({
  saveServerTheme: m.saveTheme,
}));

import {
  applyMatchSetup,
  captureMatchSetup,
  restoreAfterRestart,
} from "@/actions/cloud/server-only/match-setups";

const actor = { userId: "user" } as never;
const data = {
  server: { Name: "Old" },
  game: { script: "Cup.Script.txt", settings: {} },
  maps: [
    { file: "Cup\\a.Map.Gbx", uid: "a", name: "A" },
    { file: "b.Map.Gbx", uid: "b", name: "B" },
  ],
  plugins: [],
};
const folders: Record<string, { name: string; isDir: boolean }[]> = {
  "/UserData": [{ name: "Scripts", isDir: true }],
  "/UserData/Scripts": [
    { name: "Modes", isDir: true },
    { name: "Libs", isDir: true },
  ],
  "/UserData/Scripts/Modes": [{ name: "Cup.Script.txt", isDir: false }],
  "/UserData/Scripts/Libs": [{ name: "Lib.Script.txt", isDir: false }],
};

beforeEach(() => {
  vi.resetAllMocks();
  m.capture.mockResolvedValue(data);
  m.apply.mockResolvedValue([]);
  m.list.mockImplementation(async (_a, _s, path: string) => folders[path]);
  m.read.mockResolvedValue(Buffer.from("file"));
  m.setupCreate.mockResolvedValue({ id: "setup" });
  m.call.mockResolvedValue([]);
  m.theme.mockResolvedValue({
    theme: null,
    inherited: "default",
    inheritedFrom: null,
  });
});

describe("saving a setup", () => {
  it("stores every map, mode and library with its folder", async () => {
    const result = await captureMatchSetup(actor, "project", "Cup", {
      id: "server",
      name: "Server",
    });
    expect(result).toEqual({ id: "setup", files: 4, bytes: 16 });
    expect(m.fileCreate.mock.calls.map(([call]) => call.data.path)).toEqual([
      "/UserData/Maps/Cup/a.Map.Gbx",
      "/UserData/Maps/b.Map.Gbx",
      "/UserData/Scripts/Modes/Cup.Script.txt",
      "/UserData/Scripts/Libs/Lib.Script.txt",
    ]);
  });

  it.each([
    [
      "its own theme",
      { theme: "default", inherited: "broadcast", inheritedFrom: "Group" },
      "default",
    ],
    [
      "its group's theme",
      { theme: null, inherited: "broadcast", inheritedFrom: "Group" },
      "broadcast",
    ],
    [
      "no theme",
      { theme: null, inherited: "default", inheritedFrom: null },
      null,
    ],
  ])("stores the guests and %s", async (_case, theme, expected) => {
    m.theme.mockResolvedValue(theme);
    m.call.mockResolvedValue([{ Login: "one" }, { Login: "two" }]);
    await captureMatchSetup(actor, "project", "Cup", { id: "s", name: "S" });
    expect(m.setupCreate.mock.calls[0][0].data.data).toMatchObject({
      ...data,
      theme: expected,
      guests: ["one", "two"],
    });
  });

  it("works for a server without a Scripts folder", async () => {
    m.list.mockResolvedValue([{ name: "Maps", isDir: true }]);
    const result = await captureMatchSetup(actor, "project", "Cup", {
      id: "server",
      name: "Server",
    });
    expect(result.files).toBe(2);
  });

  it("keeps no half setup when a map can't be read", async () => {
    m.read
      .mockResolvedValueOnce(Buffer.from("file"))
      .mockRejectedValueOnce(new Error("File not found"));
    await expect(
      captureMatchSetup(actor, "project", "Cup", { id: "s", name: "S" }),
    ).rejects.toThrow(/b\.Map\.Gbx/);
    expect(m.setupDelete).toHaveBeenCalledWith({ where: { id: "setup" } });
  });

  it("reads nothing from a server the user doesn't administer", async () => {
    m.permission.mockImplementation(() => {
      throw new Error("Unauthorized");
    });
    await expect(
      captureMatchSetup(actor, "project", "Cup", { id: "s", name: "S" }),
    ).rejects.toThrow("Unauthorized");
    expect(m.capture).not.toHaveBeenCalled();
  });
});

describe("applying a setup", () => {
  const files = Array.from({ length: 12 }, (_, i) => ({
    id: `f${i}`,
    size: 4,
    path: `/UserData/Maps/Cup/${i}.Map.Gbx`,
    data: Buffer.from("file"),
  }));

  // What the server answers after the setup was applied
  let server: {
    script: string;
    playing: string;
    settings: Record<string, unknown>;
    guests: string[];
  };
  const calls = () => m.call.mock.calls.map(([method]) => method as string);

  beforeEach(() => {
    server = {
      script: "Cup.Script.txt",
      playing: "a",
      settings: {},
      guests: [],
    };
    m.maps.mockResolvedValue(data.maps);
    m.call.mockImplementation(async (method: string) => {
      switch (method) {
        case "GetScriptName":
          return { CurrentValue: server.script };
        case "GetCurrentMapInfo":
          return { UId: server.playing };
        case "GetModeScriptSettings":
          return server.settings;
        case "GetGuestList":
          return server.guests.map((Login) => ({ Login }));
        case "JumpToMapIndex":
          server.playing = "a";
      }
    });
    m.multicall.mockImplementation(async (batch: [string, string][]) =>
      batch.map(([, login]) => (login === "bad" ? null : true)),
    );
    m.setupFind.mockResolvedValue({ data, files });
    m.fileFind.mockImplementation(async ({ where }) =>
      files.filter((file) => where.id.in.includes(file.id)),
    );
  });

  it("uploads all files in batches before applying, under the event's name", async () => {
    await applyMatchSetup(actor, "setup", "target", {
      serverName: "Final",
      includePlugins: false,
    });
    const uploads = m.upload.mock.calls.map(([, , form]) => form as FormData);
    expect(uploads.map((form) => form.getAll("files").length)).toEqual([10, 2]);
    expect(uploads[0].getAll("paths[]")[0]).toBe("/UserData/Maps/Cup");
    expect(m.upload.mock.invocationCallOrder[1]).toBeLessThan(
      m.apply.mock.invocationCallOrder[0],
    );
    const [, serverId, applied, sections] = m.apply.mock.calls[0];
    expect(serverId).toBe("target");
    expect(applied.server.Name).toBe("Final");
    expect(sections).toEqual(["server", "maps", "game"]);
  });

  it("adds plugins only when asked", async () => {
    await applyMatchSetup(actor, "setup", "target", {
      serverName: "Final",
      includePlugins: true,
    });
    expect(m.apply.mock.calls[0][3]).toContain("plugins");
  });

  const apply = () =>
    applyMatchSetup(actor, "setup", "target", {
      serverName: "Final",
      includePlugins: false,
    });

  it("sets the theme before the plugins and adds only missing guests", async () => {
    server.guests = ["one", "by-hand"];
    m.setupFind.mockResolvedValue({
      data: { ...data, theme: "broadcast", guests: ["one", "two", "bad"] },
      files: [],
    });
    expect(await apply()).toEqual(["These guests could not be added: bad"]);
    expect(m.saveTheme).toHaveBeenCalledWith("user", "target", {
      preset: "broadcast",
    });
    expect(m.saveTheme.mock.invocationCallOrder[0]).toBeLessThan(
      m.apply.mock.invocationCallOrder[0],
    );
    expect(m.multicall).toHaveBeenCalledWith([
      ["AddGuest", "two"],
      ["AddGuest", "bad"],
    ]);

    // A restart empties the list
    server.guests = [];
    m.multicall.mockClear();
    await restoreAfterRestart(actor, "setup", "target", "Final");
    expect(m.multicall.mock.calls[0][0]).toHaveLength(3);
  });

  it("leaves theme and guests alone for a setup saved without them", async () => {
    expect(await apply()).toEqual([]);
    expect(m.saveTheme).not.toHaveBeenCalled();
    expect(calls()).not.toContain("GetGuestList");
  });

  it("reports a theme that can't be set instead of failing the match", async () => {
    m.setupFind.mockResolvedValue({
      data: { ...data, theme: "gone" },
      files: [],
    });
    m.saveTheme.mockRejectedValue(new Error("Invalid theme preset"));
    expect(await apply()).toEqual([
      "The plugin theme could not be set: Invalid theme preset",
    ]);
  });

  it("saves the setup as the file the server starts with", async () => {
    expect(await apply()).toEqual([]);
    expect(m.call).toHaveBeenLastCalledWith(
      "SaveMatchSettings",
      "MatchSettings/default.txt",
    );
  });

  it("leaves a map the server was already playing, and only then saves", async () => {
    server.playing = "stock-map";
    await apply();
    expect(calls().indexOf("JumpToMapIndex")).toBeGreaterThan(-1);
    expect(calls().indexOf("JumpToMapIndex")).toBeLessThan(
      calls().indexOf("SaveMatchSettings"),
    );
  });

  it.each([
    ["another script runs", () => (server.script = "Stock.Script.txt")],
    ["a map is missing", () => m.maps.mockResolvedValue([data.maps[0]])],
    [
      "a stock map is left",
      () => m.maps.mockResolvedValue([...data.maps, { uid: "stock" }]),
    ],
    [
      "the order is wrong",
      () => m.maps.mockResolvedValue([...data.maps].reverse()),
    ],
  ])("fails, so it is tried again, when %s", async (_case, arrange) => {
    arrange();
    m.apply.mockResolvedValue(["why it went wrong"]);
    await expect(apply()).rejects.toThrow(/why it went wrong/);
    expect(calls()).not.toContain("SaveMatchSettings");
  });

  it("reports mode settings the server did not take over", async () => {
    m.setupFind.mockResolvedValue({
      data: {
        ...data,
        game: {
          script: "Cup.Script.txt",
          settings: { S_Points: 50, S_Ratio: 0.1, S_Gone: 1 },
        },
      },
      files: [],
    });
    // 0.1 as a 32-bit float; S_Gone does not exist in the running script
    server.settings = { S_Points: 100, S_Ratio: 0.10000000149011612 };
    expect(await apply()).toEqual([
      "The server changed these mode settings: S_Points",
    ]);
  });

  it("after a restart only restores the options, so no match is interrupted", async () => {
    server.playing = "b";
    expect(
      await restoreAfterRestart(actor, "setup", "target", "Final"),
    ).toEqual([]);
    expect(m.apply.mock.calls[0][2].server.Name).toBe("Final");
    expect(m.apply.mock.calls[0][3]).toEqual(["server"]);
    expect(m.upload).not.toHaveBeenCalled();
    expect(calls()).not.toContain("JumpToMapIndex");

    server.script = "Stock.Script.txt";
    expect(
      await restoreAfterRestart(actor, "setup", "target", "Final"),
    ).toEqual(["The server runs Stock.Script.txt instead of Cup.Script.txt"]);
  });
});
