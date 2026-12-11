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
    serverMachines: {},
  },
  withMachine: vi.fn(),
  withServerMachine: vi.fn(),
  withLinkedMachine: vi.fn(),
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
  withServerMachine: m.withServerMachine,
  withLinkedMachine: m.withLinkedMachine,
  runControllerScript: m.script,
}));
beforeEach(() => {
  vi.clearAllMocks();
  m.session.permissions = ["servers:s:admin"];
  m.db.servers.findFirst.mockResolvedValue({
    host: "h",
    port: 5000,
    machine: {
      host: "direct-host",
      sshPort: 22,
      username: "root",
      publicKey: "pub",
    },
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
    [
      "targets",
      () => getControllerTargets("s", { projectId: "p", machineId: "m" }),
    ],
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
    await expect(
      getControllerTargets("s", { projectId: "p", machineId: "m" }),
    ).rejects.toBeTruthy();
    expect(m.withMachine).not.toHaveBeenCalled();
  });

  it("reads direct machine targets with server admin rights only", async () => {
    m.withServerMachine.mockImplementation(
      async (_id: string, run: (conn: object) => unknown) => run({}),
    );
    m.script.mockResolvedValue("@@targets\n[]");
    await expect(getControllerTargets("s", null)).resolves.toMatchObject({
      data: [],
    });
    expect(m.withServerMachine).toHaveBeenCalledOnce();
  });

  it("returns the direct machine and a non-manageable direct link", async () => {
    m.link.mockResolvedValue({
      type: "pyplanet",
      projectId: null,
      cloudServerId: null,
      container: "c",
    });
    const result = await getServerController("s");
    expect(result.data?.machine).toEqual({
      host: "direct-host",
      sshPort: 22,
      username: "root",
      publicKey: "pub",
    });
    expect(result.data?.link).toMatchObject({
      projectName: null,
      canManage: false,
      projectId: null,
      machineId: null,
    });
  });
});
