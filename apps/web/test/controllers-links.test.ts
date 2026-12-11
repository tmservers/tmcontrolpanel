import {
  forgetControllers,
  linkProvisionedController,
  runControllerScript,
} from "@/actions/cloud/server-only/controllers";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  ssh: vi.fn(),
  db: { serverControllers: { upsert: vi.fn(), deleteMany: vi.fn() } },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dbclient", () => ({ getClient: () => m.db }));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));
vi.mock("@/lib/ssh", () => ({ runSSHScript: m.ssh }));
vi.mock("@/actions/cloud/server-only/machines", () => ({}));

const stack = { projectId: "p", machineId: "m", serverNumber: 2 };

beforeEach(() => vi.resetAllMocks());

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
