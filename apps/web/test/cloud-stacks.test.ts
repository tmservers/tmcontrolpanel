import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/utils", () => ({ generateRandomString: () => "random" }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    _roles: string[],
    cb: (s: unknown) => Promise<unknown>,
  ) => {
    try {
      return { data: await cb({ user: { id: "admin" } }) };
    } catch (e) {
      return { error: (e as Error).message, code: (e as Error).name };
    }
  },
}));
vi.mock("@/actions/cloud/server-only/machines", () => ({}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: vi.fn(),
}));
vi.mock("@/lib/dbclient", () => ({}));
vi.mock("@/lib/gbx-service", () => ({ gbxService: {} }));
vi.mock("@/lib/ssh", () => ({ executeSSHScript: vi.fn() }));
vi.mock("./servers", () => ({
  assertCloudServerId: vi.fn(),
  viewPermissions: () => [],
}));

import {
  dediCredentials,
  listStacks,
  nextStackNumber,
  stackNumbers,
  stackPorts,
  stackTags,
  withoutStackTags,
} from "@/lib/cloud/stacks";
import { cloudProvisioningStage } from "@/services/cloud/stacks";

describe("cloud stack helpers", () => {
  it("deduplicates stack numbers, sorts them, and ignores non-stack keys", () => {
    expect(
      stackNumbers({
        "2.version": "1",
        "0.version": "1",
        "2.x": "y",
        type: "dedi",
      }),
    ).toEqual([0, 2]);
  });
  it("chooses the next number after the maximum, or one when empty", () => {
    expect(nextStackNumber({ type: "dedi" })).toBe(1);
    expect(nextStackNumber({ "0.version": "1", "2.version": "1" })).toBe(3);
  });
  it("builds ports and stack tags", () => {
    expect(stackPorts(2)).toEqual({
      port: 2352,
      xmlrpc_port: 5002,
      fm_port: 3302,
    });
    const creds = {
      superadmin_password: "s",
      admin_password: "a",
      user_password: "u",
      filemanager_password: "f",
    };
    expect(stackTags(2, creds)).toEqual({
      "2.authorization.superadmin.password": "s",
      "2.authorization.admin.password": "a",
      "2.authorization.user.password": "u",
      "2.filemanager.password": "f",
      "2.version": "1",
    });
    expect(stackTags(2, creds, "pyplanet")["2.servercontroller.type"]).toBe(
      "pyplanet",
    );
  });
  it("removes only keys for the requested stack number", () => {
    expect(
      withoutStackTags(
        { "1.version": "1", "10.version": "1", type: "dedi" },
        1,
      ),
    ).toEqual({ "10.version": "1", type: "dedi" });
  });
  it("lists stacks with names, parsed versions, and nullable controllers", () => {
    expect(
      listStacks("machine", {
        "0.version": "1",
        "2.version": "4",
        "2.servercontroller.type": "pyplanet",
      }),
    ).toEqual([
      {
        number: 0,
        name: "machine",
        port: 2350,
        xmlrpcPort: 5000,
        fmPort: 3300,
        version: 1,
        controller: null,
      },
      {
        number: 2,
        name: "machine 3",
        port: 2352,
        xmlrpcPort: 5002,
        fmPort: 3302,
        version: 4,
        controller: "pyplanet",
      },
    ]);
  });
  it("strips whitespace and escapes dollar signs in dedi credentials", () => {
    expect(
      dediCredentials({
        dediLogin: " a b ",
        dediPassword: " p $ x ",
        roomPassword: " r m ",
      }),
    ).toEqual({ dedi_login: "ab", dedi_password: "p$$x", room_password: "rm" });
  });
});

describe("cloud provisioning stages", () => {
  it.each([
    ["creating", null, "creating"],
    ["starting", null, "booting"],
    ["off", null, "booting"],
    ["stopping", null, "booting"],
    ["rebuilding", null, "booting"],
    ["running", false, "installing"],
    ["running", true, "connected"],
    ["deleting", null, "failed"],
    ["unknown", null, "failed"],
  ] as const)("maps %s with panelConnected=%s", (status, connected, stage) => {
    expect(cloudProvisioningStage(status as never, connected)).toBe(stage);
  });
});
