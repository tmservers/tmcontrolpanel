import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  call: vi.fn(),
  requirePermission: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    roles: string[],
    action: (session: unknown) => Promise<unknown>,
  ) => {
    mocks.auth(roles);
    try {
      return { data: await action({ user: { id: "viewer" } }) };
    } catch (error) {
      return { error: (error as Error).message };
    }
  },
}));
vi.mock("@/lib/actor", () => ({
  actorFromSession: (session: unknown) => ({ session }),
  requirePermission: mocks.requirePermission,
}));
vi.mock("@/lib/gbx-service", () => ({
  getGbxClient: () => ({ call: mocks.call }),
}));

import { getModeScript } from "@/services/gbx/game";

const info = {
  Name: "Trackmania/TM_Rounds_Online.Script.txt",
  CompatibleMapTypes: "",
  Description: "",
  Version: "1",
  ParamDescs: [],
  CommandDescs: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.call.mockImplementation(async (method: string) =>
    method === "GetModeScriptInfo" ? info : { S_PointsLimit: 50 },
  );
});

describe("getModeScript", () => {
  it("reads info and settings together for server moderators", async () => {
    expect(await getModeScript("s1")).toEqual({
      data: { info, settings: { S_PointsLimit: 50 } },
    });
    expect(mocks.auth).toHaveBeenCalledWith([
      "servers:s1:moderator",
      "servers:s1:admin",
      "group:servers:s1:moderator",
      "group:servers:s1:admin",
    ]);
    expect(mocks.call.mock.calls.map(([method]) => method).sort()).toEqual([
      "GetModeScriptInfo",
      "GetModeScriptSettings",
    ]);
  });

  it("returns the error when the actor lacks permission", async () => {
    mocks.requirePermission.mockImplementation(() => {
      throw new Error("Forbidden");
    });
    expect(await getModeScript("s1")).toEqual({ error: "Forbidden" });
    expect(mocks.call).not.toHaveBeenCalled();
  });
});
