import {
  connectServerMachine,
  controllerPowerAction,
  disconnectServerMachine,
  installServerController,
  linkServerController,
  removeServerController,
  saveControllerPlugins,
  saveControllerSettings,
  unlinkServerController,
  updateServerController,
} from "@/actions/controllers";
import { envLine } from "@/lib/controllers/scripts";
import { ServerError } from "@/types/responses";
import { beforeEach, describe, expect, it, vi } from "vitest";

const SERVER_ADMIN = "servers:s:admin";
const PROJECT_ADMIN = "hetzner:p:admin";
const STORED_SECRET = "stored-secret";

const m = vi.hoisted(() => ({
  session: { user: { id: "u" }, permissions: [] as string[] },
  link: null as null | Record<string, string | null>,
  // Output of each remote script, picked by a piece of its text
  outputs: [] as [string, string][],
  run: vi.fn(),
  machine: vi.fn(),
  serverMachine: vi.fn(),
  linkedMachine: vi.fn(),
  connect: vi.fn(),
  execute: vi.fn(),
  keyPair: vi.fn(),
  encrypt: vi.fn(),
  credsKey: vi.fn(),
  reachable: vi.fn(),
  setTags: vi.fn(),
  audit: vi.fn(),
  clearUi: vi.fn(),
  publish: vi.fn(),
  db: {
    servers: { findFirst: vi.fn() },
    serverControllers: { upsert: vi.fn(), deleteMany: vi.fn() },
    serverMachines: { upsert: vi.fn(), deleteMany: vi.fn() },
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));
vi.mock("@/lib/gbx-service", () => ({
  gbxService: { clearControllerUi: m.clearUi },
  publishServerEvent: m.publish,
}));
vi.mock("@/lib/dbclient", () => ({ getClient: () => m.db }));
vi.mock("@/lib/server-credentials", () => ({
  encryptServerPassword: m.encrypt,
  requireServerCredentialsKey: m.credsKey,
}));
vi.mock("@/lib/ssh", () => ({
  connectToSSHServer: m.connect,
  executeSSHScript: m.execute,
  generateSSHKeyPair: m.keyPair,
  installKeyScript: (key: string) => `install ${key}`,
}));
vi.mock("@/actions/cloud/server-only/node-local-host", () => ({
  assertReachableFromEveryNode: m.reachable,
}));
vi.mock("@/services/cloud/servers", () => ({
  assertCloudServerId: (id: string) => {
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("Invalid server id");
  },
}));
vi.mock("@/lib/utils", () => ({
  hasPermissionSync: (s: typeof m.session, wanted: string[]) =>
    wanted.some((x) => s.permissions.includes(x)),
  getErrorMessage: (e: Error) => e.message,
  generateRandomString: (length: number) => "r".repeat(length),
}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    wanted: string[],
    run: (s: typeof m.session) => unknown,
  ) => {
    if (!wanted.some((x) => m.session.permissions.includes(x)))
      return { error: "Unauthorized" };
    try {
      return { data: await run(m.session) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  },
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: m.audit,
}));
vi.mock("@/actions/cloud/server-only/controllers", () => ({
  controllerPermissions: (id: string) => [`servers:${id}:admin`],
  controllerProjectPermissions: (id: string) => [`hetzner:${id}:admin`],
  findControllerLink: async () => m.link,
  requireControllerLink: async () => {
    if (!m.link) throw new Error("Not linked");
    return m.link;
  },
  withMachine: m.machine,
  withServerMachine: m.serverMachine,
  withLinkedMachine: m.linkedMachine,
  runControllerScript: m.run,
  stackContainer: (n: number, type: string) => `stack-${n}-${type}-1`,
  stackTemplates: () => ({
    controllers: {
      evosc: "services:\n  evosc:\n    image: evosc\n\nvolumes:\n  evosc-data:",
      maniacontrol: "",
      minicontrol:
        "services:\n  minicontrol:\n    image: mini\n\nvolumes:\n  user-data:",
      pyplanet: "services:\n  pyplanet:\n    image: py\n\nvolumes:\n  py-data:",
    },
    mysql: "services:\n  mysql:\n    image: mysql\n\nvolumes:\n  mysql-data:",
  }),
  pyplanetSettings: () => "",
}));

const linked = (type: string) => ({
  type,
  projectId: "p",
  cloudServerId: "m",
  container: `stack-1-${type}-1`,
});

const status = (env: string[], keys: string) => `@@now
1000
@@inspect
${JSON.stringify([
  {
    Config: { Image: "x", Env: env, Labels: {} },
    State: {
      Status: "running",
      Running: true,
      Restarting: false,
      ExitCode: 0,
      StartedAt: "2026-01-01T00:00:00Z",
      FinishedAt: "0001-01-01T00:00:00Z",
    },
    RestartCount: 0,
    HostConfig: {},
    Mounts: [{ Destination: "/app/server" }],
  },
])}
@@compose
1
@@envkeys
${keys}
@@managed
1
@@version
1.0
`;

const miniStatus = (env: string[] = []) =>
  status(env, "MINI_ADMINS MINI_EXCLUDED_PLUGINS");

const mini = {
  type: "minicontrol" as const,
  admins: ["one"],
  contactInfo: "me",
  identifier: "app",
  secret: "",
};

const target = { projectId: "p", machineId: "m" };
const install = {
  ...target,
  serverNumber: 1,
  controller: { type: "pyplanet" as const, admins: ["one"] },
};

const STACK_FACTS = `@@dir
/stacks/stack-1
@@files
-f /h/docker-compose.yml
@@env
@@services
dedicated|stack-1-dedicated-1
`;

const scripts = () => m.run.mock.calls.map((call) => call[1] as string);
const lastScript = () => scripts().at(-1)!;

beforeEach(() => {
  vi.clearAllMocks();
  m.session.permissions = [SERVER_ADMIN, PROJECT_ADMIN];
  m.link = linked("pyplanet");
  m.outputs = [];
  m.run.mockImplementation(
    async (_: unknown, script: string) =>
      m.outputs.find(([part]) => script.includes(part))?.[1] ?? "",
  );
  m.machine.mockImplementation(
    async (
      _p: string,
      _m: string,
      run: (conn: object, machine: object) => unknown,
    ) =>
      run(
        {},
        {
          provider: { setTags: m.setTags },
          server: { id: "m", tags: { "1.version": "1" } },
        },
      ),
  );
  m.serverMachine.mockImplementation(
    async (_id: string, run: (conn: object) => unknown) => run({}),
  );
  m.linkedMachine.mockImplementation(
    async (_id: string, _link: unknown, run: (conn: object) => unknown) =>
      run({}),
  );
  m.keyPair.mockReturnValue({
    publicKey: "ssh-ed25519 AAAA",
    privateKey: "private-key",
  });
  m.encrypt.mockReturnValue("encrypted-private-key");
  m.connect.mockResolvedValue({ end: vi.fn() });
  m.execute.mockResolvedValue(undefined);
  m.db.serverMachines.upsert.mockResolvedValue(undefined);
  m.setTags.mockResolvedValue(undefined);
  m.audit.mockResolvedValue(undefined);
  m.db.servers.findFirst.mockResolvedValue({ id: "s" });
});

describe("controller action permissions", () => {
  it.each([
    ["power", () => controllerPowerAction("s", "restart")],
    ["update", () => updateServerController("s")],
    ["settings", () => saveControllerSettings("s", mini)],
    ["plugins", () => saveControllerPlugins("s", [])],
    [
      "link",
      () => linkServerController("s", { machine: target, container: "c" }),
    ],
    ["unlink", () => unlinkServerController("s")],
    ["install", () => installServerController("s", install)],
    ["remove", () => removeServerController("s")],
  ])("refuses %s without server admin rights", async (_, run) => {
    m.session.permissions = [PROJECT_ADMIN, "servers:other:admin"];
    expect((await run()).error).toBe("Unauthorized");
    expect(m.machine).not.toHaveBeenCalled();
    expect(m.db.serverControllers.deleteMany).not.toHaveBeenCalled();
  });

  it.each([
    [
      "link",
      () => linkServerController("s", { machine: target, container: "c" }),
    ],
    ["install", () => installServerController("s", install)],
    ["remove", () => removeServerController("s")],
  ])("refuses %s without rights on the cloud project", async (_, run) => {
    m.session.permissions = [SERVER_ADMIN];
    expect((await run()).error).toContain("cloud project");
    expect(m.machine).not.toHaveBeenCalled();
  });

  it("lets a server admin operate a linked controller", async () => {
    m.session.permissions = [SERVER_ADMIN];
    expect((await controllerPowerAction("s", "restart")).error).toBeUndefined();
    expect(lastScript()).toContain("C='stack-1-pyplanet-1'");
    expect(lastScript()).toContain('docker start "$C"');
  });
});

describe("controller action input", () => {
  it.each([
    [
      "container name",
      () => linkServerController("s", { machine: target, container: "a;id" }),
    ],
    [
      "machine id",
      () =>
        linkServerController("s", {
          machine: { ...target, machineId: "../x" },
          container: "c",
        }),
    ],
    [
      "admin login",
      () =>
        saveControllerSettings("s", { type: "maniacontrol", admins: ["a;id"] }),
    ],
    ["plugin id", () => saveControllerPlugins("s", ["$(id)"])],
    [
      "server number",
      () => installServerController("s", { ...install, serverNumber: 10 }),
    ],
    [
      "admin login at install",
      () =>
        installServerController("s", {
          ...install,
          controller: { type: "maniacontrol", admins: ["$(id)"] },
        }),
    ],
  ])("refuses an invalid %s before SSH", async (_, run) => {
    expect((await run()).error).toBeTruthy();
    expect(m.machine).not.toHaveBeenCalled();
  });

  it("refuses unknown power actions", async () => {
    await expect(controllerPowerAction("s", "rm" as never)).rejects.toThrow(
      ServerError,
    );
    expect(m.machine).not.toHaveBeenCalled();
  });

  it("refuses settings of another controller", async () => {
    const result = await saveControllerSettings("s", mini);
    expect(result.error).toContain("another controller");
    expect(m.run).not.toHaveBeenCalled();
  });
});

describe("linking", () => {
  const SCAN = `@@stacks
stack-1
@@containers
stack-1-dedicated-1|evoesports/trackmania:latest|running|stack-1|dedicated|0.0.0.0:5001->5000/tcp
stack-1-evosc-1|evoesports/evosc:latest|running|stack-1|evosc|
`;

  it("takes the controller type from the machine", async () => {
    m.link = null;
    m.run.mockResolvedValue(SCAN);
    const result = await linkServerController("s", {
      machine: target,
      container: "stack-1-evosc-1",
    });
    expect(result.error).toBeUndefined();
    expect(m.db.serverControllers.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { serverId: "s" },
        update: {
          type: "evosc",
          projectId: "p",
          cloudServerId: "m",
          container: "stack-1-evosc-1",
        },
      }),
    );
  });

  it("links a direct machine with server admin rights only", async () => {
    m.session.permissions = [SERVER_ADMIN];
    m.link = null;
    m.run.mockResolvedValue(SCAN);
    const result = await linkServerController("s", {
      machine: null,
      container: "stack-1-evosc-1",
    });
    expect(result.error).toBeUndefined();
    expect(m.db.serverControllers.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          projectId: null,
          cloudServerId: null,
        }),
        update: expect.objectContaining({
          projectId: null,
          cloudServerId: null,
        }),
      }),
    );
  });

  it("tells the GBX service when a controller is linked or unlinked", async () => {
    m.link = null;
    m.run.mockResolvedValue(SCAN);
    await linkServerController("s", {
      machine: target,
      container: "stack-1-evosc-1",
    });
    expect(m.publish).toHaveBeenCalledWith({
      type: "server.updated",
      serverId: "s",
    });
    m.publish.mockClear();
    await unlinkServerController("s");
    expect(m.publish).toHaveBeenCalledWith({
      type: "server.updated",
      serverId: "s",
    });
  });

  it("refuses a container that isn't a controller", async () => {
    m.run.mockResolvedValue(SCAN);
    const result = await linkServerController("s", {
      machine: target,
      container: "stack-1-dedicated-1",
    });
    expect(result.error).toContain("no known server controller");
    expect(m.db.serverControllers.upsert).not.toHaveBeenCalled();
  });
});

describe("direct machine connection", () => {
  const input = {
    host: "host.example",
    sshPort: 22,
    username: "root",
    password: "secret-password",
  };

  it("installs a key and stores only its encrypted private key and host pin", async () => {
    m.connect.mockImplementation(
      async (
        _h: string,
        _p: number,
        _u: string,
        auth: unknown,
        pin: { save: (fp: string) => void },
      ) => {
        expect(auth).toEqual({ password: "secret-password" });
        pin.save("SHA256:fingerprint");
        return { end: vi.fn() };
      },
    );
    const result = await connectServerMachine("s", input);
    expect(result.data).toEqual({ keyInstalled: true });
    expect(m.execute).toHaveBeenCalledWith(
      expect.anything(),
      "install ssh-ed25519 AAAA",
    );
    expect(m.db.serverMachines.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          privateKey: "encrypted-private-key",
          hostKeyFingerprint: "SHA256:fingerprint",
        }),
      }),
    );
    expect(JSON.stringify(m.audit.mock.calls)).not.toContain("secret-password");
    expect(JSON.stringify(result)).not.toMatch(/secret-password|private-key/);
  });

  it("saves nothing when password authentication fails", async () => {
    m.connect.mockRejectedValue(new Error("login failed"));
    expect((await connectServerMachine("s", input)).error).toBe("login failed");
    expect(m.db.serverMachines.upsert).not.toHaveBeenCalled();
  });

  it("does not connect without a password", async () => {
    const { password: _password, ...withoutPassword } = input;
    expect((await connectServerMachine("s", withoutPassword)).data).toEqual({
      keyInstalled: false,
    });
    expect(m.connect).not.toHaveBeenCalled();
  });

  it("refuses an expected host key that doesn't match before saving", async () => {
    const { password: _password, ...withoutPassword } = input;
    m.connect.mockRejectedValue(
      new ServerError("host key doesn't match", "SSHHostKeyMismatch"),
    );
    const result = await connectServerMachine("s", {
      ...withoutPassword,
      hostKeyFingerprint: "SHA256:mLiIHSOqQY0V9MxaARyAx39zZvLxre/7mYeSauuAQME",
    });
    expect(result.error).toBe("host key doesn't match");
    expect(m.db.serverMachines.upsert).not.toHaveBeenCalled();
  });

  it("saves with an expected host key when only the login is refused", async () => {
    const { password: _password, ...withoutPassword } = input;
    m.connect.mockRejectedValue(
      new Error("All configured authentication methods failed"),
    );
    const result = await connectServerMachine("s", {
      ...withoutPassword,
      hostKeyFingerprint: "SHA256:mLiIHSOqQY0V9MxaARyAx39zZvLxre/7mYeSauuAQME",
    });
    expect(result.data).toEqual({ keyInstalled: false });
    expect(m.db.serverMachines.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          hostKeyFingerprint:
            "SHA256:mLiIHSOqQY0V9MxaARyAx39zZvLxre/7mYeSauuAQME",
        }),
      }),
    );
  });

  it("refuses connect and disconnect while a direct link exists", async () => {
    m.db.servers.findFirst.mockResolvedValue({
      controller: { projectId: null },
    });
    expect((await connectServerMachine("s", input)).error).toContain(
      "Unlink the controller",
    );
    expect((await disconnectServerMachine("s")).error).toContain(
      "Unlink the controller",
    );
  });

  it("requires server admin rights to connect or disconnect", async () => {
    m.session.permissions = [];
    expect((await connectServerMachine("s", input)).error).toBe("Unauthorized");
    expect((await disconnectServerMachine("s")).error).toBe("Unauthorized");
  });
});

describe("MiniControl settings and plugins", () => {
  beforeEach(() => {
    m.link = linked("minicontrol");
  });

  it("keeps the stored secret when none is sent", async () => {
    m.outputs = [["@@envkeys", miniStatus([`SECRET=${STORED_SECRET}`])]];
    expect((await saveControllerSettings("s", mini)).error).toBeUndefined();
    expect(lastScript()).toContain(envLine("MINI_SECRET", STORED_SECRET));
    expect(m.run.mock.calls.at(-1)![2]).toContain(STORED_SECRET);
  });

  it("drops the secret and world records without an identifier", async () => {
    m.outputs = [["@@envkeys", miniStatus([`SECRET=${STORED_SECRET}`])]];
    await saveControllerSettings("s", { ...mini, identifier: "" });
    expect(lastScript()).toContain(envLine("MINI_SECRET", ""));
    expect(lastScript()).toContain(
      envLine("MINI_EXCLUDED_PLUGINS", "tm2020/worldrecords"),
    );
  });

  it("refuses world records without API credentials", async () => {
    m.outputs = [["@@envkeys", miniStatus()]];
    const result = await saveControllerPlugins("s", ["tm2020/worldrecords"]);
    expect(result.error).toContain("identifier and secret");
    expect(m.run).toHaveBeenCalledTimes(1);
  });
});

describe("ManiaControl admins", () => {
  it("takes rights away before the restart that would keep them", async () => {
    m.link = linked("maniacontrol");
    m.outputs = [["@@inspect", status([], "MC_ADMINS")]];
    const result = await saveControllerSettings("s", {
      type: "maniacontrol",
      admins: ["one"],
    });
    expect(result.error).toBeUndefined();
    const script = lastScript();
    expect(script).toContain('MC_ADMINS="one"');
    expect(script.lastIndexOf("\nrun_helper\n")).toBeGreaterThan(-1);
    expect(script.lastIndexOf("\nrun_helper\n")).toBeLessThan(
      script.indexOf("if ! recreate"),
    );
  });
});

describe("PyPlanet admins", () => {
  const save = (admins: { login: string; level: number }[]) =>
    saveControllerSettings("s", { type: "pyplanet", admins });

  beforeEach(() => {
    m.outputs = [["@@envkeys", status(["PY_ADMINS=owner,boss"], "PY_ADMINS")]];
  });

  it("leaves the owner list alone when every owner stays master admin", async () => {
    const result = await save([
      { login: "owner", level: 3 },
      { login: "boss", level: 3 },
      { login: "new", level: 3 },
    ]);
    expect(result.error).toBeUndefined();
    expect(lastScript()).not.toContain("PY_ADMINS=");
  });

  it("doesn't restart for a live change, and refuses one that drops an owner", async () => {
    const live = (admins: { login: string; level: number }[]) =>
      saveControllerSettings("s", { type: "pyplanet", admins }, true);
    const owner = { login: "owner", level: 3 };
    expect(
      (await live([owner, { login: "boss", level: 3 }])).error,
    ).toBeUndefined();
    expect(lastScript()).toContain("docker exec");
    expect(lastScript()).not.toMatch(/docker (stop|start|restart)/);
    const runs = m.run.mock.calls.length;
    expect((await live([owner])).error).toContain("needs a restart");
    // Only the status was read
    expect(m.run.mock.calls.length).toBe(runs + 1);
  });

  it("drops removed and demoted owners, who would be promoted again", async () => {
    await save([{ login: "owner", level: 3 }]);
    expect(lastScript()).toContain(envLine("PY_ADMINS", "owner"));
    await save([
      { login: "owner", level: 1 },
      { login: "boss", level: 3 },
    ]);
    expect(lastScript()).toContain(envLine("PY_ADMINS", "boss"));
  });

  it.each([
    ["unknown level", [{ login: "a", level: 4 }]],
    ["invalid login", [{ login: "a;id", level: 1 }]],
    [
      "double login",
      [
        { login: "a", level: 1 },
        { login: "a", level: 2 },
      ],
    ],
  ])("refuses an %s before SSH", async (_, admins) => {
    expect((await save(admins)).error).toBeTruthy();
    expect(m.machine).not.toHaveBeenCalled();
  });
});

describe("installing and removing", () => {
  it.each([
    ["project", { projectId: "other" }],
    ["machine", { cloudServerId: "other" }],
    ["stack", { container: "stack-2-pyplanet-1" }],
  ])("refuses to install on another %s than linked", async (_, change) => {
    m.link = { ...linked("pyplanet"), ...change };
    const result = await installServerController("s", install);
    expect(result.error).toContain("Unlink the current controller");
    expect(m.machine).not.toHaveBeenCalled();
  });

  it("installs, links and tags, also when tagging fails", async () => {
    m.link = null;
    m.outputs = [["@@services", STACK_FACTS]];
    m.setTags.mockRejectedValue(new Error("too many tags"));
    expect((await installServerController("s", install)).error).toBeUndefined();
    expect(m.db.serverControllers.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ container: "stack-1-pyplanet-1" }),
      }),
    );
    expect(m.setTags).toHaveBeenCalledWith("m", {
      "1.version": "1",
      "1.servercontroller.type": "pyplanet",
    });
  });

  it("refuses a stack without a game server", async () => {
    m.link = null;
    m.outputs = [["@@services", STACK_FACTS.replace("dedicated|", "other|")]];
    const result = await installServerController("s", install);
    expect(result.error).toContain("not found on this machine");
    expect(m.run).toHaveBeenCalledTimes(1);
    expect(m.db.serverControllers.upsert).not.toHaveBeenCalled();
  });

  it("clears the windows a removed controller leaves in game", async () => {
    m.outputs = [["@@services", STACK_FACTS]];
    m.clearUi.mockRejectedValue(new Error("service is down"));
    expect((await removeServerController("s")).error).toBeUndefined();
    expect(m.clearUi).toHaveBeenCalledWith("s");
    expect(m.db.serverControllers.deleteMany).toHaveBeenCalled();
    expect(m.publish).toHaveBeenCalledWith({
      type: "server.updated",
      serverId: "s",
    });
  });

  it("only clears them when the controller stopped", async () => {
    await controllerPowerAction("s", "start");
    expect(m.clearUi).not.toHaveBeenCalled();
    await controllerPowerAction("s", "stop");
    expect(m.clearUi).toHaveBeenCalledWith("s");
  });

  it("keeps the link when removing fails on the machine", async () => {
    m.run.mockRejectedValue(new Error("docker is down"));
    expect((await removeServerController("s")).error).toBe("docker is down");
    expect(m.db.serverControllers.deleteMany).not.toHaveBeenCalled();
    expect(m.setTags).not.toHaveBeenCalled();
  });

  it("refuses to remove a container the panel didn't set up", async () => {
    m.link = { ...linked("pyplanet"), container: "my-pyplanet" };
    expect((await removeServerController("s")).error).toBeTruthy();
    expect(m.machine).not.toHaveBeenCalled();
  });

  it("refuses install while a direct controller link exists", async () => {
    m.link = {
      type: "pyplanet",
      projectId: null,
      cloudServerId: null,
      container: "c",
    };
    expect((await installServerController("s", install)).error).toContain(
      "Unlink the current controller",
    );
    expect(m.machine).not.toHaveBeenCalled();
  });

  it("cannot remove a direct controller", async () => {
    m.link = {
      type: "pyplanet",
      projectId: null,
      cloudServerId: null,
      container: "stack-1-pyplanet-1",
    };
    expect((await removeServerController("s")).error).toContain(
      "only remove controllers",
    );
    expect(m.machine).not.toHaveBeenCalled();
  });
});

describe("controller audit log", () => {
  it("records a success and a failure once each, without secrets", async () => {
    m.link = linked("minicontrol");
    m.outputs = [["@@envkeys", miniStatus()]];
    const settings = { ...mini, secret: "new-secret" };
    await saveControllerSettings("s", settings);
    expect(m.audit).toHaveBeenCalledTimes(1);
    expect(m.audit.mock.calls[0].slice(0, 3)).toEqual([
      "u",
      "s",
      "server.controller.settings",
    ]);

    m.linkedMachine.mockRejectedValueOnce(new Error("no route to host"));
    await saveControllerSettings("s", settings);
    expect(m.audit).toHaveBeenCalledTimes(2);
    expect(m.audit.mock.calls[1][4]).toBe("no route to host");
    expect(JSON.stringify(m.audit.mock.calls)).not.toContain("new-secret");
  });
});
