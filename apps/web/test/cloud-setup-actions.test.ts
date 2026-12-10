import type { CloudServerSetupSchemaType } from "@/forms/admin/cloud/setup-steps/cloud/cloud-server-setup-schema";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  session: { user: { id: "admin" } },
  provider: {} as Record<string, unknown> & { kind: string },
  machines: {
    getProvisioningProvider: vi.fn(),
    getCloudMachine: vi.fn(),
    connectToCloudMachine: vi.fn(),
    encryptPrivateKey: vi.fn(),
  },
  db: {
    create: vi.fn(),
    update: vi.fn(),
    findUnique: vi.fn(),
    deleteMany: vi.fn(),
  },
  hetznerCreate: vi.fn(),
  audit: vi.fn(),
  authorize: vi.fn(),
  savePanel: vi.fn(),
  forgetControllers: vi.fn(),
  ssh: vi.fn(),
  keys: vi.fn(),
  dediTemplate: vi.fn(),
  tmServerTemplate: vi.fn(),
  freeSlots: "FREESLOTS|0,2,3",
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
    cloudServers: m.db,
    hetznerServers: { create: m.hetznerCreate },
  }),
}));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));
vi.mock("@/actions/cloud/server-only/machines", () => m.machines);
vi.mock("@/actions/cloud/server-only/controllers", () => ({
  forgetControllers: m.forgetControllers,
}));
vi.mock("@/actions/cloud/server-only/panel-target", () => ({
  authorizePanelTarget: m.authorize,
  savePanelServer: m.savePanel,
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: m.audit,
}));
vi.mock("@/lib/ssh", () => ({
  executeSSHScript: m.ssh,
  generateSSHKeyPair: m.keys,
}));
vi.mock("@/lib/cloud/preflight", () => ({
  FREE_SLOTS_SCRIPT: "free-slots-script",
  parseFreeSlots: (output: string) => {
    const line = output
      .split(/\r?\n/)
      .find((item) => item.startsWith("FREESLOTS|"));
    return line?.slice("FREESLOTS|".length).split(",").map(Number) ?? [];
  },
}));
vi.mock("@/lib/server-credentials", () => ({
  requireServerCredentialsKey: vi.fn(),
}));
vi.mock("@/lib/provisioning-templates", () => ({
  dediTemplate: m.dediTemplate,
  tmServerTemplate: m.tmServerTemplate,
}));

import {
  addCloudStack,
  cloudStackAction,
  createCloudServerSetup,
  deleteCloudStack,
} from "@/actions/cloud/setup";
import { TRACKMANIA_PORTS } from "@/lib/cloud/types";

const createInput = {
  name: "valid-name",
  serverType: "small",
  location: "fsn1",
  dediLogin: "player",
  dediPassword: "secret-pass",
  createServer: false,
  updateServer: false,
  groupId: "",
  serverId: "",
} satisfies CloudServerSetupSchemaType;
const stackInput = {
  dediLogin: "player",
  dediPassword: "pass",
  createServer: false,
  groupId: "",
  updateServer: false,
  serverId: "",
} as never;

function setMachine(tags: Record<string, string>) {
  m.machines.getCloudMachine.mockResolvedValue({
    id: "machine-id",
    name: "machine",
    ipv4: "1.2.3.4",
    tags,
  });
}
function tags(...numbers: number[]) {
  return Object.fromEntries(numbers.map((n) => [`${n}.version`, "1"]));
}

beforeEach(() => {
  vi.clearAllMocks();
  m.provider = {
    kind: "lightsail",
    capabilities: { provisioning: "user-data" },
    listServerTypes: vi.fn().mockResolvedValue([{ id: "small" }]),
    createServer: vi.fn().mockResolvedValue({
      server: { id: "machine-id", name: "machine", ipv4: "1.2.3.4" },
      keyPairName: "key-pair",
      staticIpName: "static-ip",
    }),
    deleteServer: vi.fn().mockResolvedValue(undefined),
    setTags: vi.fn(),
  };
  m.machines.getProvisioningProvider.mockResolvedValue(m.provider);
  m.machines.getCloudMachine.mockImplementation(async () => ({
    id: "machine-id",
    name: "machine",
    tags: tags(0),
    ipv4: "1.2.3.4",
  }));
  m.machines.connectToCloudMachine.mockResolvedValue({ end: vi.fn() });
  m.machines.encryptPrivateKey.mockReturnValue("encrypted-private-key");
  m.db.create.mockResolvedValue({ id: "row-1" });
  m.db.update.mockResolvedValue({});
  m.db.findUnique.mockResolvedValue(null);
  m.db.deleteMany.mockResolvedValue({ count: 1 });
  m.hetznerCreate.mockResolvedValue({});
  m.audit.mockResolvedValue(undefined);
  m.authorize.mockResolvedValue(undefined);
  m.savePanel.mockResolvedValue({});
  m.forgetControllers.mockResolvedValue(undefined);
  m.ssh.mockImplementation(async (_conn: unknown, script: string) => ({
    stdout: script === "free-slots-script" ? m.freeSlots : "",
    stderr: "",
  }));
  m.keys.mockReturnValue({
    publicKey: "public-key",
    privateKey: "private-key",
  });
  m.dediTemplate.mockImplementation((input: Record<string, unknown>) =>
    JSON.stringify(input),
  );
  m.tmServerTemplate.mockReturnValue("install-stack");
});

describe("cloud server provisioning actions", () => {
  it("creates a server with stack tags and ports, interpolates public IP, persists credentials, and redacts audit data", async () => {
    await createCloudServerSetup("project1", createInput);
    const request = (m.provider.createServer as ReturnType<typeof vi.fn>).mock
      .calls[0][0];
    expect(request.ports).toEqual(TRACKMANIA_PORTS);
    expect(request.tags).toMatchObject({ type: "dedi", "0.version": "1" });
    expect(request.userData("5.6.7.8")).toContain('"public_ip":"5.6.7.8"');
    // The key is stored under the requested name before the machine exists
    expect(m.db.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        provider: "lightsail",
        externalId: "valid-name",
        privateKey: "encrypted-private-key",
      }),
    });
    expect(m.db.create.mock.invocationCallOrder[0]).toBeLessThan(
      (m.provider.createServer as ReturnType<typeof vi.fn>).mock
        .invocationCallOrder[0],
    );
    expect(m.db.update).toHaveBeenCalledWith({
      where: { id: "row-1" },
      data: {
        externalId: "machine-id",
        keyPairName: "key-pair",
        staticIpName: "static-ip",
      },
    });
    expect(JSON.stringify(m.audit.mock.calls)).not.toContain("secret-pass");
    expect(JSON.stringify(m.audit.mock.calls)).toContain("*****");
  });

  it("forwards Hetzner SSH key ids and keeps a rollback key with a numeric id", async () => {
    m.provider.kind = "hetzner";
    m.db.create.mockResolvedValueOnce({
      id: "row-1",
      privateKey: new Uint8Array([1, 2, 3]),
    });
    (m.provider.createServer as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      {
        server: { id: "12345", name: "machine", ipv4: "1.2.3.4" },
        keyPairName: null,
        staticIpName: null,
      },
    );
    await createCloudServerSetup("project1", {
      ...createInput,
      sshKeyIds: ["789", "012"],
    });
    expect(m.provider.createServer).toHaveBeenCalledWith(
      expect.objectContaining({ extraSshKeyIds: ["789", "012"] }),
    );
    expect(m.hetznerCreate).toHaveBeenCalledWith({
      data: {
        hetznerId: 12345,
        publicKey: "public-key",
        privateKey: new Uint8Array([1, 2, 3]),
      },
    });
  });

  it("does not write Hetzner rollback keys for Lightsail", async () => {
    await createCloudServerSetup("project1", createInput);
    expect(m.provider.createServer).toHaveBeenCalledWith(
      expect.objectContaining({ extraSshKeyIds: undefined }),
    );
    expect(m.hetznerCreate).not.toHaveBeenCalled();
  });

  it("succeeds when keeping the Hetzner rollback key fails", async () => {
    m.provider.kind = "hetzner";
    m.hetznerCreate.mockRejectedValueOnce(
      new Error("legacy table unavailable"),
    );
    const result = await createCloudServerSetup("project1", createInput);
    expect(result.error).toBeUndefined();
    expect(m.hetznerCreate).toHaveBeenCalled();
  });

  it("rejects a server type the provider doesn't offer before creating anything", async () => {
    (
      m.provider.listServerTypes as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce([{ id: "medium" }]);
    const result = await createCloudServerSetup("project1", createInput);
    expect(result.error).toMatch("unavailable");
    expect(m.db.create).not.toHaveBeenCalled();
    expect(m.provider.createServer).not.toHaveBeenCalled();
  });

  it("rejects a name already used in the project before creating anything", async () => {
    m.db.findUnique.mockResolvedValueOnce({ id: "old" });
    const result = await createCloudServerSetup("project1", createInput);
    expect(result.error).toMatch("already exists");
    expect(m.db.create).not.toHaveBeenCalled();
    expect(m.provider.createServer).not.toHaveBeenCalled();
  });

  it("removes the stored key when the provider fails to create the machine", async () => {
    (m.provider.createServer as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("quota"),
    );
    const result = await createCloudServerSetup("project1", createInput);
    expect(result.error).toMatch("quota");
    expect(m.db.deleteMany).toHaveBeenCalledWith({ where: { id: "row-1" } });
  });

  it("cleans up provider resources if persistence fails", async () => {
    m.db.update.mockRejectedValueOnce(new Error("db failed"));
    const result = await createCloudServerSetup("project1", createInput);
    expect(result.error).toMatch("db failed");
    expect(m.provider.deleteServer).toHaveBeenCalledWith("machine-id", {
      keyPairName: "key-pair",
      staticIpName: "static-ip",
    });
    expect(m.db.deleteMany).toHaveBeenCalledWith({ where: { id: "row-1" } });
  });

  it("rejects invalid names before calling the provider", async () => {
    const result = await createCloudServerSetup("project1", {
      ...createInput,
      name: "Uppercase",
    });
    expect(result.error).toBeTruthy();
    expect(m.provider.createServer).not.toHaveBeenCalled();
  });
});

describe("cloud stack actions", () => {
  it("adds the next stack and updates tags", async () => {
    setMachine(tags(0, 1));
    const result = await addCloudStack("project1", "machine-id", stackInput);
    expect(result.data).toMatchObject({ serverNumber: 2, name: "machine 3" });
    expect(m.ssh).toHaveBeenCalledOnce();
    expect(m.provider.setTags).toHaveBeenCalledWith(
      "machine-id",
      expect.objectContaining({
        "0.version": "1",
        "1.version": "1",
        "2.version": "1",
      }),
    );
  });

  it("uses the lowest available SSH slot after excluding slots in tags", async () => {
    m.provider.capabilities = { provisioning: "ssh" };
    m.provider.kind = "custom";
    setMachine(tags(0, 1));
    const result = await addCloudStack("project1", "machine-id", stackInput);
    expect(result.data).toMatchObject({ serverNumber: 2, name: "machine 3" });
    expect(m.ssh.mock.calls[0][1]).toBe("free-slots-script");
    expect(m.ssh.mock.calls[1][1]).toBe("install-stack");
    expect(m.tmServerTemplate).toHaveBeenCalledWith(
      expect.objectContaining({
        stack_name: "stack-2",
        port: 2352,
        xmlrpc_port: 5002,
        fm_port: 3302,
      }),
    );
    expect(m.provider.setTags).toHaveBeenCalledWith(
      "machine-id",
      expect.objectContaining({ "2.version": "1" }),
    );
  });

  it("uses sequential tags for user-data providers without running the slot script", async () => {
    setMachine(tags(0, 1));
    const result = await addCloudStack("project1", "machine-id", stackInput);
    expect(result.data).toMatchObject({ serverNumber: 2, name: "machine 3" });
    expect(m.ssh).toHaveBeenCalledOnce();
    expect(m.ssh.mock.calls[0][1]).toBe("install-stack");
  });

  it("rejects stack numbers over nine without SSH", async () => {
    setMachine(tags(0, 1, 2, 3, 4, 5, 6, 7, 8, 9));
    expect(
      (await addCloudStack("project1", "machine-id", stackInput)).error,
    ).toMatch(/at most/);
    expect(m.ssh).not.toHaveBeenCalled();
  });

  it("rejects Lightsail tag overflow without SSH", async () => {
    setMachine(
      Object.fromEntries(
        Array.from({ length: 46 }, (_, i) => [`other${i}`, "x"]),
      ),
    );
    expect(
      (await addCloudStack("project1", "machine-id", stackInput)).error,
    ).toMatch(/tag limit/);
    expect(m.ssh).not.toHaveBeenCalled();
  });

  it("rejects unknown stacks without SSH and deletes a known stack's containers and tags", async () => {
    setMachine(tags(0));
    expect((await deleteCloudStack("project1", "machine-id", 1)).error).toMatch(
      /not found/,
    );
    expect(m.ssh).not.toHaveBeenCalled();
    await deleteCloudStack("project1", "machine-id", 0);
    expect(m.ssh.mock.calls[0][1]).toContain("docker compose -p stack-0");
    expect(m.ssh.mock.calls[0][1]).toContain("down -v");
    expect(m.ssh.mock.calls[0][1]).toContain("--remove-orphans");
    expect(m.ssh.mock.calls[0][1]).toContain("com.docker.compose.project");
    expect(m.forgetControllers).toHaveBeenCalledWith(
      "project1",
      "machine-id",
      0,
    );
    expect(m.provider.setTags).toHaveBeenCalledWith("machine-id", {});
  });

  it("dispatches restart and stop scripts, rejecting invalid actions and stack numbers", async () => {
    setMachine(tags(0, 1));
    await cloudStackAction("project1", "machine-id", 1, "restart");
    expect(m.ssh.mock.calls.at(-1)?.[1]).toMatch(/stack-1\/restart\.sh/);
    await cloudStackAction("project1", "machine-id", 1, "stop");
    expect(m.ssh.mock.calls.at(-1)?.[1]).toMatch(/stack-1\/down\.sh$/);
    expect(
      (await cloudStackAction("project1", "machine-id", 1, "bad" as never))
        .error,
    ).toBeTruthy();
    expect(
      (await cloudStackAction("project1", "machine-id", -1, "restart")).error,
    ).toBeTruthy();
    expect(
      (await cloudStackAction("project1", "machine-id", 1.5, "restart")).error,
    ).toBeTruthy();
  });
});
