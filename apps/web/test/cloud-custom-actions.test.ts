import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  session: { user: { id: "admin" } },
  provider: { kind: "custom", setTags: vi.fn() } as Record<string, unknown> & {
    kind: string;
    setTags: ReturnType<typeof vi.fn>;
  },
  db: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
  },
  machines: {
    getProvisioningProvider: vi.fn(),
    getCloudMachine: vi.fn(),
    connectToCloudMachine: vi.fn(),
    encryptPrivateKey: vi.fn(),
  },
  connectSSH: vi.fn(),
  execute: vi.fn(),
  run: vi.fn(),
  keys: vi.fn(),
  audit: vi.fn(),
  authorize: vi.fn(),
  savePanel: vi.fn(),
  credsKey: vi.fn(),
  template: vi.fn(),
  lookup: vi.fn(),
  freeSlots: [0] as number[],
  cluster: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    _roles: string[],
    cb: (s: typeof m.session) => Promise<unknown>,
  ) => {
    try {
      return { data: await cb(m.session) };
    } catch (e) {
      return {
        error: (e as Error).message,
        code: (e as { code?: string }).code ?? (e as Error).name,
      };
    }
  },
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({ cloudServers: m.db }),
}));
vi.mock("@/lib/cloud/machine-ssh", () => ({
  encryptPrivateKey: m.machines.encryptPrivateKey,
}));
vi.mock("@/lib/cloud/preflight", () => ({
  PREFLIGHT_SCRIPT: "preflight",
  parseFreeSlots: (output: string) => {
    const line = output
      .split(/\r?\n/)
      .find((item) => item.startsWith("FREESLOTS|"));
    return (
      line?.slice("FREESLOTS|".length).split(",").filter(Boolean).map(Number) ??
      []
    );
  },
  parsePreflight: () => [
    { id: "disk", label: "Disk", status: "ok", detail: "Enough" },
  ],
  preflightPassed: (checks: { status: string }[]) =>
    checks.every((check) => check.status !== "fail"),
}));
vi.mock("@/lib/cloud/ssh-provisioning", () => ({
  PROVISION_STATE_SCRIPT: "state",
  isNodeLocalHost: (host: string) =>
    host === "host.docker.internal" || host.startsWith("127."),
  isPrivateIpv4: (ip: string) =>
    ip.startsWith("10.") ||
    ip.startsWith("127.") ||
    ip.startsWith("172.17.") ||
    ip.startsWith("192.168.") ||
    ip.startsWith("169.254.") ||
    ip.startsWith("100.64."),
  parseProvisionState: (output: string) => ({ state: output }),
  startProvisioningScript: (script: string) => `start:${script}`,
}));
vi.mock("@/lib/ssh", () => ({
  connectToSSHServer: m.connectSSH,
  executeSSHScript: m.execute,
  generateSSHKeyPair: m.keys,
  runSSHScript: m.run,
  installKeyScript: (key: string) =>
    `set -e\nmkdir -p ~/.ssh && chmod 700 ~/.ssh\ntouch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys\ngrep -qxF '${key}' ~/.ssh/authorized_keys || echo '${key}' >> ~/.ssh/authorized_keys`,
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: m.audit,
}));
vi.mock("@/actions/cloud/server-only/machines", () => m.machines);
vi.mock("@/actions/cloud/server-only/panel-target", () => ({
  authorizePanelTarget: m.authorize,
  savePanelServer: m.savePanel,
}));
vi.mock("@/lib/server-credentials", () => ({
  requireServerCredentialsKey: m.credsKey,
}));
vi.mock("@/lib/provisioning-templates", () => ({ dediTemplate: m.template }));
vi.mock("@/lib/hetzner-controller", () => ({
  controllerForProvisioning: () => undefined,
}));
vi.mock("@/lib/gbx-service", () => ({
  gbxService: { clusterOverview: m.cluster },
}));
vi.mock("dns/promises", () => ({ default: { lookup: m.lookup } }));

import {
  provisionCustomMachine,
  registerCustomMachine,
  runCustomPreflight,
} from "@/actions/cloud/custom";

const registerInput = {
  name: "own-vps",
  host: "machine.example.com",
  sshPort: 2222,
  rootPassword: "root-secret",
  hostKeyFingerprint: "SHA256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
};
const provisionInput = {
  dediLogin: "player",
  dediPassword: "secret",
  createServer: false,
  groupId: "",
  updateServer: false,
  serverId: "",
};
const conn = { end: vi.fn() };
const machine = { id: "row-id", name: "own-vps", ipv4: "192.0.2.5", tags: {} };

beforeEach(() => {
  vi.clearAllMocks();
  m.provider = {
    kind: "custom",
    setTags: vi.fn().mockResolvedValue(undefined),
  };
  m.db.findUnique.mockResolvedValue(null);
  m.db.create.mockResolvedValue({ id: "row-id" });
  m.db.deleteMany.mockResolvedValue({ count: 1 });
  m.machines.getProvisioningProvider.mockResolvedValue(m.provider);
  m.machines.getCloudMachine.mockResolvedValue(machine);
  m.machines.connectToCloudMachine.mockResolvedValue(conn);
  m.connectSSH.mockResolvedValue(conn);
  m.execute.mockResolvedValue({ stdout: "", stderr: "" });
  m.run.mockImplementation(async (_conn: unknown, script: string) => ({
    output: script === "state" ? "none" : `FREESLOTS|${m.freeSlots.join(",")}`,
  }));
  m.keys.mockReturnValue({
    publicKey: "ssh-ed25519 AAAAB3NzaC1yc2E=",
    privateKey: "private-key",
  });
  m.machines.encryptPrivateKey.mockReturnValue("encrypted-key");
  m.audit.mockResolvedValue(undefined);
  m.authorize.mockResolvedValue(undefined);
  m.savePanel.mockResolvedValue({ panelServerId: "panel-id" });
  m.template.mockReturnValue("rendered-script");
  m.credsKey.mockReturnValue(undefined);
  m.freeSlots = [0];
});

describe("registerCustomMachine", () => {
  const workers = (...nodeIds: string[]) => ({
    workers: nodeIds.map((nodeId) => ({ nodeId })),
  });

  it("refuses a host-local address when GBX workers run on several nodes", async () => {
    m.cluster.mockResolvedValueOnce(workers("contabo", "hetzner", "hetzner"));
    const result = await registerCustomMachine("project", {
      ...registerInput,
      host: "host.docker.internal",
    });
    expect(result.code).toBe("CloudHostNodeLocal");
    expect(m.db.create).not.toHaveBeenCalled();
  });

  it("allows a host-local address on one node or when the cluster is unknown", async () => {
    m.cluster.mockResolvedValueOnce(workers("a", "a"));
    const one = await registerCustomMachine("project", {
      ...registerInput,
      name: "one",
      host: "host.docker.internal",
      rootPassword: undefined,
    });
    expect(one.error).toBeUndefined();
    m.cluster.mockRejectedValueOnce(new Error("down"));
    const unknown = await registerCustomMachine("project", {
      ...registerInput,
      name: "two",
      host: "127.0.0.1",
      rootPassword: undefined,
    });
    expect(unknown.error).toBeUndefined();
  });

  it("installs a key as the panel really generates them", async () => {
    const ssh = await vi.importActual<typeof import("@/lib/ssh")>("@/lib/ssh");
    const keys = ssh.generateSSHKeyPair();
    m.keys.mockReturnValue(keys);
    const result = await registerCustomMachine("project", registerInput);
    expect(result.data).toMatchObject({ keyInstalled: true });
    expect(m.execute.mock.calls[0][1]).toContain(`'${keys.publicKey}'`);
  });

  it("doesn't ask the cluster about shared addresses", async () => {
    await registerCustomMachine("project", {
      ...registerInput,
      host: "10.20.0.1",
      rootPassword: undefined,
    });
    expect(m.cluster).not.toHaveBeenCalled();
  });

  it("rejects non-custom projects and names already taken before creating", async () => {
    m.machines.getProvisioningProvider.mockResolvedValueOnce({
      kind: "lightsail",
    });
    expect((await registerCustomMachine("project", registerInput)).code).toBe(
      "CloudProviderMismatch",
    );
    m.db.findUnique.mockResolvedValueOnce({ id: "existing" });
    expect((await registerCustomMachine("project", registerInput)).code).toBe(
      "CloudServerNameTaken",
    );
    expect(m.db.create).not.toHaveBeenCalled();
  });

  it("stores connection details, public key, encrypted private key and fingerprint", async () => {
    await registerCustomMachine("project", {
      ...registerInput,
      rootPassword: undefined,
    });
    expect(m.db.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        projectId: "project",
        provider: "custom",
        externalId: "own-vps",
        host: registerInput.host,
        sshPort: 2222,
        publicKey: "ssh-ed25519 AAAAB3NzaC1yc2E=",
        privateKey: "encrypted-key",
        hostKeyFingerprint: registerInput.hostKeyFingerprint,
      }),
    });
  });

  it("installs the public key as root, removes the record on failure, and never audits the password", async () => {
    m.execute.mockRejectedValueOnce(new Error("SSH denied"));
    const result = await registerCustomMachine("project", registerInput);
    expect(result.error).toContain("Could not install the SSH key");
    expect(m.connectSSH).toHaveBeenCalledWith(
      registerInput.host,
      2222,
      "root",
      { password: "root-secret" },
      expect.any(Object),
    );
    expect(m.execute.mock.calls[0][1]).toContain(">> ~/.ssh/authorized_keys");
    expect(m.db.deleteMany).toHaveBeenCalledWith({ where: { id: "row-id" } });
    expect(JSON.stringify(m.audit.mock.calls)).not.toContain("root-secret");
  });
});

describe("runCustomPreflight", () => {
  it("returns one SSH failure check when the connection fails", async () => {
    m.machines.connectToCloudMachine.mockRejectedValueOnce(
      new Error("connection refused"),
    );
    const result = await runCustomPreflight("project", "own-vps");
    expect(result.data).toEqual([
      {
        id: "ssh",
        label: "SSH access",
        status: "fail",
        detail: "Connection refused",
      },
    ]);
    expect(result.error).toBeUndefined();
  });
});

describe("provisionCustomMachine", () => {
  it.each([
    ["running", "CloudProvisioningRunning"],
    ["succeeded", "CloudAlreadyProvisioned"],
  ])("refuses state %s", async (state, code) => {
    m.run.mockResolvedValueOnce({ output: state });
    const result = await provisionCustomMachine(
      "project",
      "own-vps",
      provisionInput,
    );
    expect(result.code).toBe(code);
    expect(m.provider.setTags).not.toHaveBeenCalled();
  });

  it("refuses a failed preflight", async () => {
    m.machines.connectToCloudMachine
      .mockResolvedValueOnce(conn)
      .mockRejectedValueOnce(new Error("no SSH"));
    m.run.mockResolvedValueOnce({ output: "none" });
    const result = await provisionCustomMachine(
      "project",
      "own-vps",
      provisionInput,
    );
    expect(result.code).toBe("CloudPreflightFailed");
    expect(m.provider.setTags).not.toHaveBeenCalled();
  });

  it("uses the first free slot when slot 0 is busy", async () => {
    m.freeSlots = [2, 3];
    const result = await provisionCustomMachine(
      "project",
      "own-vps",
      provisionInput,
    );
    expect(result.data).toEqual({ panelServerId: "panel-id" });
    expect(m.template).toHaveBeenCalledWith(
      expect.objectContaining({
        stack_name: "stack-2",
        port: 2352,
        xmlrpc_port: 5002,
        fm_port: 3302,
      }),
    );
    expect(m.provider.setTags).toHaveBeenCalledWith(
      "row-id",
      expect.objectContaining({ "2.version": expect.any(String) }),
    );
    expect(m.savePanel).toHaveBeenCalledWith(
      m.session,
      expect.anything(),
      expect.objectContaining({ name: "own-vps 3", port: 5002, fm_port: 3302 }),
      { serverNumber: 2, type: undefined },
    );
  });

  it("returns CloudNoFreeSlot when preflight found no free slots", async () => {
    m.freeSlots = [];
    const result = await provisionCustomMachine(
      "project",
      "own-vps",
      provisionInput,
    );
    expect(result.code).toBe("CloudNoFreeSlot");
    expect(m.provider.setTags).not.toHaveBeenCalled();
  });

  it("sets stack tags before starting, resolves hostnames to IPv4 and returns panel save result", async () => {
    m.machines.getCloudMachine.mockResolvedValueOnce({
      ...machine,
      ipv4: "machine.example.com",
    });
    m.lookup.mockResolvedValueOnce({ address: "198.51.100.8" });
    const result = await provisionCustomMachine(
      "project",
      "own-vps",
      provisionInput,
    );
    expect(result.data).toEqual({ panelServerId: "panel-id" });
    expect(m.provider.setTags.mock.invocationCallOrder[0]).toBeLessThan(
      m.execute.mock.invocationCallOrder[0],
    );
    expect(m.provider.setTags).toHaveBeenCalledWith(
      "row-id",
      expect.objectContaining({
        type: "dedi",
        "0.version": expect.any(String),
      }),
    );
    expect(m.lookup).toHaveBeenCalledWith("machine.example.com", { family: 4 });
    expect(m.template).toHaveBeenCalledWith(
      expect.objectContaining({ public_ip: "198.51.100.8" }),
    );
    expect(m.execute).toHaveBeenCalledWith(conn, "start:rendered-script");
  });

  it("uses IPv4 literals directly and permits retry after a failed run with stack tags", async () => {
    m.run.mockResolvedValueOnce({ output: "failed" });
    m.machines.getCloudMachine.mockResolvedValueOnce({
      ...machine,
      tags: { "0.version": "1" },
    });
    await provisionCustomMachine("project", "own-vps", provisionInput);
    expect(m.lookup).not.toHaveBeenCalled();
    expect(m.template).toHaveBeenCalledWith(
      expect.objectContaining({ public_ip: "192.0.2.5" }),
    );
    expect(m.provider.setTags).toHaveBeenCalled();
  });

  it.each([
    ["private IPv4 literal", "172.17.0.1"],
    ["hostname resolving to private IPv4", "machine.example.com"],
  ])("omits public_ip for a %s", async (_label, host) => {
    m.machines.getCloudMachine.mockResolvedValueOnce({
      ...machine,
      ipv4: host,
    });
    if (host === "machine.example.com")
      m.lookup.mockResolvedValueOnce({ address: "172.17.0.1" });
    await provisionCustomMachine("project", "own-vps", provisionInput);
    expect(m.template).toHaveBeenCalledWith(
      expect.objectContaining({ public_ip: undefined }),
    );
  });

  it("sets public_ip for a public IPv4 literal", async () => {
    m.machines.getCloudMachine.mockResolvedValueOnce({
      ...machine,
      ipv4: "198.51.100.8",
    });
    await provisionCustomMachine("project", "own-vps", provisionInput);
    expect(m.template).toHaveBeenCalledWith(
      expect.objectContaining({ public_ip: "198.51.100.8" }),
    );
  });
});
