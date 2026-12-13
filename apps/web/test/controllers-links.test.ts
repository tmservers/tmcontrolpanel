import {
  forgetControllers,
  linkProvisionedController,
  runControllerScript,
} from "@/actions/cloud/server-only/controllers";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  ssh: vi.fn(),
  connect: vi.fn(),
  decrypt: vi.fn(),
  cloudConnect: vi.fn(),
  db: {
    serverControllers: { upsert: vi.fn(), deleteMany: vi.fn() },
    serverMachines: { findFirst: vi.fn(), updateMany: vi.fn() },
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dbclient", () => ({ getClient: () => m.db }));
vi.mock("@/lib/server-credentials", () => ({
  decryptServerPassword: m.decrypt,
}));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));
vi.mock("@/lib/ssh", () => ({
  runSSHScript: m.ssh,
  connectToSSHServer: m.connect,
}));
vi.mock("@/actions/cloud/server-only/machines", () => ({
  getProvisioningProvider: vi.fn(async () => "provider"),
  getCloudMachine: vi.fn(async () => ({ id: "cloud" })),
  connectToCloudMachine: m.cloudConnect,
}));

const stack = { projectId: "p", machineId: "m", serverNumber: 2 };

beforeEach(() => {
  vi.resetAllMocks();
  m.db.serverMachines.findFirst.mockResolvedValue({
    host: "host",
    sshPort: 2222,
    username: "root",
    privateKey: "encrypted",
    publicKey: "pub",
    hostKeyFingerprint: null,
  });
  m.decrypt.mockReturnValue("private");
  m.db.serverMachines.updateMany.mockResolvedValue({ count: 1 });
});

describe("controller links of provisioned servers", () => {
  it("links the controller that was set up with the server", async () => {
    await linkProvisionedController("s", stack, "evosc");
    const data = {
      type: "evosc",
      projectId: "p",
      cloudServerId: "m",
      container: "stack-2-evosc-1",
    };
    expect(m.db.serverControllers.upsert).toHaveBeenCalledWith({
      where: { serverId: "s" },
      create: { serverId: "s", ...data },
      update: data,
    });
  });

  it("drops the old link when the server moves to a stack without one", async () => {
    await linkProvisionedController("s", stack, undefined);
    expect(m.db.serverControllers.deleteMany).toHaveBeenCalledWith({
      where: { serverId: "s" },
    });
    expect(m.db.serverControllers.upsert).not.toHaveBeenCalled();
  });

  it("never fails the setup", async () => {
    m.db.serverControllers.upsert.mockRejectedValue(new Error("db is down"));
    await expect(
      linkProvisionedController("s", stack, "evosc"),
    ).resolves.toBeUndefined();
  });

  it("forgets one stack of a machine, or all of them", async () => {
    await forgetControllers("p", "m", 0);
    await forgetControllers("p", "m");
    const where = { projectId: "p", cloudServerId: "m" };
    expect(m.db.serverControllers.deleteMany.mock.calls).toEqual([
      [{ where: { ...where, container: { startsWith: "stack-0-" } } }],
      [{ where }],
    ]);
  });
});

describe("runControllerScript", () => {
  it("cuts secrets out of the error of a failed script", async () => {
    m.ssh.mockResolvedValue({ output: "login with hunter2 failed", code: 1 });
    await expect(
      runControllerScript({} as never, "x", ["hunter2"]),
    ).rejects.toThrow("login with ***** failed");
  });
});

describe("server machine links", () => {
  it("connects using the stored host, port, user and decrypted key", async () => {
    const conn = { end: vi.fn() };
    m.connect.mockResolvedValue(conn);
    const { withServerMachine } =
      await import("@/actions/cloud/server-only/controllers");
    await expect(
      withServerMachine("s", async (actual) => actual),
    ).resolves.toBe(conn);
    expect(m.connect).toHaveBeenCalledWith(
      "host",
      2222,
      "root",
      "private",
      expect.objectContaining({
        hostKeyFingerprint: null,
        save: expect.any(Function),
      }),
    );
    expect(conn.end).toHaveBeenCalledOnce();
  });

  it("pins only the matching public key when no fingerprint is saved", async () => {
    const conn = { end: vi.fn() };
    m.connect.mockImplementation(
      async (
        _h: string,
        _p: number,
        _u: string,
        _key: string,
        pin: { save: (fp: string) => Promise<void> },
      ) => {
        await pin.save("SHA256:first");
        return conn;
      },
    );
    const { withServerMachine } =
      await import("@/actions/cloud/server-only/controllers");
    await withServerMachine("s", async () => undefined);
    expect(m.db.serverMachines.updateMany).toHaveBeenCalledWith({
      where: { serverId: "s", publicKey: "pub", hostKeyFingerprint: null },
      data: { hostKeyFingerprint: "SHA256:first" },
    });
  });

  it("throws without a machine row and ends after callback failure", async () => {
    const { withServerMachine } =
      await import("@/actions/cloud/server-only/controllers");
    m.db.serverMachines.findFirst.mockResolvedValueOnce(null);
    await expect(withServerMachine("s", async () => undefined)).rejects.toThrow(
      "No machine",
    );
    const conn = { end: vi.fn() };
    m.connect.mockResolvedValue(conn);
    await expect(
      withServerMachine("s", async () => {
        throw new Error("callback");
      }),
    ).rejects.toThrow("callback");
    expect(conn.end).toHaveBeenCalledOnce();
  });

  it("uses the cloud path only for a cloud link", async () => {
    const { withLinkedMachine } =
      await import("@/actions/cloud/server-only/controllers");
    const conn = { end: vi.fn() };
    m.cloudConnect.mockResolvedValue(conn);
    const result = await withLinkedMachine(
      "s",
      { projectId: "p", cloudServerId: "c" },
      async (actual) => actual,
    );
    expect(result).toBe(conn);
    expect(m.cloudConnect).toHaveBeenCalledOnce();
    expect(conn.end).toHaveBeenCalledOnce();
    const direct = { end: vi.fn() };
    m.connect.mockResolvedValue(direct);
    await withLinkedMachine(
      "s",
      { projectId: null, cloudServerId: null },
      async () => undefined,
    );
    expect(m.connect).toHaveBeenCalledOnce();
  });
});
