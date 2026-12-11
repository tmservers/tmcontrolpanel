import {
  getControllerTargets,
  getServerController,
  getServerControllerLogs,
  getServerControllerPlugins,
  getServerControllerSettings,
  getServerControllerStatus,
} from "@/services/controllers";
import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  session: { user: { id: "u" }, permissions: [] as string[] },
  db: {
    servers: { findFirst: vi.fn() },
    cloudProjects: { findMany: vi.fn() },
    cloudServers: { findFirst: vi.fn() },
  },
  withMachine: vi.fn(),
  script: vi.fn(),
  link: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    permissions: string[],
    run: (s: typeof m.session) => unknown,
  ) => {
    if (
      !permissions.some((permission) =>
        m.session.permissions.includes(permission),
      )
    )
      throw new Error("Unauthorized");
    return { data: await run(m.session) };
  },
}));
vi.mock("@/lib/utils", () => ({
  hasPermissionSync: (s: typeof m.session, p: string[]) =>
    p.some((x) => s.permissions.includes(x)),
}));
vi.mock("@/lib/dbclient", () => ({ getClient: () => m.db }));
vi.mock("@/actions/cloud/server-only/controllers", () => ({
  controllerPermissions: (id: string) => [`servers:${id}:admin`],
  controllerProjectPermissions: (id: string) => [`hetzner:${id}:admin`],
  findControllerLink: m.link,
  requireControllerLink: vi.fn(),
  withMachine: m.withMachine,
  runControllerScript: m.script,
}));
beforeEach(() => {
  vi.clearAllMocks();
  m.session.permissions = ["servers:s:admin"];
  m.db.servers.findFirst.mockResolvedValue({
    host: "h",
    port: 5000,
    watchdog: null,
    serverPlugins: [],
  });
  m.db.cloudProjects.findMany.mockResolvedValue([
    { id: "p", name: "Project", provider: "hetzner" },
  ]);
  m.db.cloudServers.findFirst.mockResolvedValue(null);
  m.link.mockResolvedValue({
    type: "pyplanet",
    projectId: "p",
    cloudServerId: "m",
    container: "c",
  });
  m.withMachine.mockResolvedValue([]);
});
describe("controller services", () => {
  it.each([
    ["info", () => getServerController("s")],
    ["status", () => getServerControllerStatus("s")],
    ["logs", () => getServerControllerLogs("s", 10)],
    ["settings", () => getServerControllerSettings("s")],
    ["plugins", () => getServerControllerPlugins("s")],
    ["targets", () => getControllerTargets("s", "p", "m")],
  ])("requires server admin rights for %s", async (_, read) => {
    m.session.permissions = ["hetzner:p:admin", "servers:other:admin"];
    await expect(read()).rejects.toThrow("Unauthorized");
    expect(m.withMachine).not.toHaveBeenCalled();
  });
  it("lists only manageable projects and hides an inaccessible linked project name", async () => {
    const result = await getServerController("s");
    expect(result.data?.projects).toEqual([]);
    expect(result.data?.link).toMatchObject({
      projectName: "Cloud project (no access)",
      canManage: false,
    });
  });
  it("requires project rights for targets", async () => {
    await expect(getControllerTargets("s", "p", "m")).rejects.toBeTruthy();
    expect(m.withMachine).not.toHaveBeenCalled();
  });
});
