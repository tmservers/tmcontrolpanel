import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  liveSnapshot: vi.fn(),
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
  getGbxClient: () => ({ call: vi.fn() }),
  gbxService: { liveSnapshot: mocks.liveSnapshot },
}));

import { getPauseState } from "@/services/gbx/game";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.liveSnapshot.mockResolvedValue({
    liveInfo: { isPaused: true, pauseAvailable: true, players: {} },
    activePlayers: [],
    activeMap: null,
  });
});

describe("getPauseState", () => {
  it("returns only the pause flags to server moderators", async () => {
    expect(await getPauseState("s1")).toEqual({
      data: { isPaused: true, pauseAvailable: true },
    });
    expect(mocks.auth).toHaveBeenCalledWith(
      expect.arrayContaining(["servers:s1:moderator", "servers:s1:admin"]),
    );
    expect(mocks.requirePermission).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      "s1",
    );
    expect(mocks.liveSnapshot).toHaveBeenCalledWith("s1");
  });

  it("does not read live state without permission", async () => {
    mocks.requirePermission.mockImplementation(() => {
      throw new Error("Unauthorized");
    });

    expect(await getPauseState("s1")).toEqual({ error: "Unauthorized" });
    expect(mocks.liveSnapshot).not.toHaveBeenCalled();
  });
});
