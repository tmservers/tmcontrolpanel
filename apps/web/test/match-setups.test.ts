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
}));

import {
  applyMatchSetup,
  captureMatchSetup,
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

  beforeEach(() => {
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
});
