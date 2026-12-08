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
  parsePreflight: () => [
    { id: "disk", label: "Disk", status: "ok", detail: "Enough" },
  ],
  preflightPassed: (checks: { status: string }[]) =>
    checks.every((check) => check.status !== "fail"),
}));
vi.mock("@/lib/cloud/ssh-provisioning", () => ({
  PROVISION_STATE_SCRIPT: "state",
  parseProvisionState: (output: string) => ({ state: output }),
  startProvisioningScript: (script: string) => `start:${script}`,
}));
vi.mock("@/lib/ssh", () => ({
  connectToSSHServer: m.connectSSH,
  executeSSHScript: m.execute,
  generateSSHKeyPair: m.keys,
  runSSHScript: m.run,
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
  m.run.mockResolvedValue({ output: "none" });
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
});

describe("registerCustomMachine", () => {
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
    expect(m.execute.mock.calls[0][1]).toContain(
      ">> /root/.ssh/authorized_keys",
    );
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
});
