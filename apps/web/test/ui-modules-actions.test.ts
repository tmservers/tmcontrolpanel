import { sessionClaimsSchema } from "@tmcontrolpanel/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  upsert: vi.fn(),
  deleteMany: vi.fn(),
  audit: vi.fn(),
  apply: vi.fn(),
  reset: vi.fn(),
  getUiModules: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dbclient", () => {
  const tx = {
    serverUiModules: { upsert: mocks.upsert, deleteMany: mocks.deleteMany },
    auditLogs: { create: mocks.audit },
  };
  return {
    getClient: () => ({
      serverUiModules: { findUnique: mocks.findUnique },
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    }),
  };
});
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn() },
  getLogger: () => ({ error: vi.fn(), info: vi.fn(), warn: vi.fn() }),
}));
vi.mock("@/lib/gbx-service", () => ({
  gbxService: {
    applyUiModules: mocks.apply,
    resetUiModules: mocks.reset,
    getUiModules: mocks.getUiModules,
  },
}));

import {
  resetUiModulesAs,
  saveUiModulesAs,
} from "@/actions/gbx/server-only/ui-modules";
import type { Actor } from "@/lib/actor";
import { getUiModulesAs } from "@/services/gbx/ui-modules";

const serverId = "server-a";
const script = "Trackmania/TM_TimeAttack_Online.Script.txt";

function actorWith(role: "moderator" | "admin"): Actor {
  const claims = sessionClaimsSchema.parse({
    id: `${role}-1`,
    login: role,
    displayName: role,
    admin: false,
    // Only the role itself; serverPermissions.moderator also lists the admin roles
    permissions: [
      `servers:${serverId}:${role}`,
      `group:servers:${serverId}:${role}`,
    ],
  });
  return { userId: `${role}-1`, login: role, displayName: role, claims };
}

describe("HUD layout actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findUnique.mockResolvedValue(null);
    mocks.apply.mockResolvedValue({ applied: true });
    mocks.reset.mockResolvedValue({ applied: true });
  });

  it("rejects moderators for reads and writes", async () => {
    const mod = actorWith("moderator");
    await expect(getUiModulesAs(mod, serverId)).rejects.toThrow();
    await expect(
      saveUiModulesAs(mod, serverId, { script, modules: [] }),
    ).rejects.toThrow();
    await expect(
      resetUiModulesAs(mod, serverId, { script, ids: [] }),
    ).rejects.toThrow();
    expect(mocks.getUiModules).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("saves for admins and audits as server.plugins.hud.edit", async () => {
    const modules = [{ id: "Race_Chrono", visible: false }];
    await expect(
      saveUiModulesAs(actorWith("admin"), serverId, { script, modules }),
    ).resolves.toEqual({ applied: true });
    expect(mocks.upsert).toHaveBeenCalledOnce();
    expect(mocks.apply).toHaveBeenCalledWith(serverId, script, modules);
    expect(mocks.audit.mock.calls[0][0].data).toMatchObject({
      action: "server.plugins.hud.edit",
      targetId: serverId,
      userId: "admin-1",
    });
  });

  it("resets for admins and audits as server.plugins.hud.reset", async () => {
    await resetUiModulesAs(actorWith("admin"), serverId, { script, ids: [] });
    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: { serverId, script },
    });
    expect(mocks.reset).toHaveBeenCalledWith(serverId, script, []);
    expect(mocks.audit.mock.calls[0][0].data).toMatchObject({
      action: "server.plugins.hud.reset",
    });
  });
});
