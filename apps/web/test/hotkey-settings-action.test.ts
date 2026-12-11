import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  update: vi.fn().mockResolvedValue({}),
  findUnique: vi.fn(),
  session: { user: { id: "user-1" } },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    _roles: string[],
    action: (session: unknown) => Promise<unknown>,
  ) => {
    try {
      return { data: await action(mocks.session) };
    } catch (error) {
      return { error: (error as Error).message };
    }
  },
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    users: { update: mocks.update, findUnique: mocks.findUnique },
  }),
}));

import { saveHotkeySettings } from "@/actions/database/hotkeys";
import { getHotkeySettings } from "@/services/database/account";

describe("hotkey settings", () => {
  beforeEach(() => vi.clearAllMocks());

  it("saves normalized bindings for the signed-in user only", async () => {
    const { data, error } = await saveHotkeySettings({
      enabled: false,
      bindings: {
        "palette.servers": "Shift+Ctrl+P",
        "palette.commands": "Mod+K",
        help: null,
      },
    });

    expect(error).toBeUndefined();
    const saved = {
      enabled: false,
      bindings: {
        "palette.servers": "ctrl+shift+p",
        "palette.commands": "mod+k",
        help: null,
      },
    };
    expect(data).toEqual(saved);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { hotkeys: saved },
    });
  });

  it("rejects invalid bindings and unknown actions without writing", async () => {
    const invalid = await saveHotkeySettings({
      enabled: true,
      bindings: { help: "ctrl+" },
    });
    const unknown = await saveHotkeySettings({
      enabled: true,
      bindings: { "admin.nuke": "x" } as never,
    });

    expect(invalid.error).toBeDefined();
    expect(unknown.error).toBeDefined();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("reads defaults when nothing is stored", async () => {
    mocks.findUnique.mockResolvedValue({ hotkeys: null });
    const { data } = await getHotkeySettings();

    expect(data).toEqual({ enabled: true, bindings: {} });
    expect(mocks.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "user-1" } }),
    );
  });
});
