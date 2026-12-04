import { serverPermissions, sessionClaimsSchema } from "@tmcontrolpanel/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  audit: vi.fn(),
  findPlugin: vi.fn(),
  runPluginCommand: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({ serverPlugins: { findUnique: mocks.findPlugin } }),
}));
vi.mock("@/lib/gbx-service", () => ({
  gbxService: { runPluginCommand: mocks.runPluginCommand },
  publishServerEvent: vi.fn(),
}));
vi.mock("@/lib/marketplace", () => ({}));
vi.mock("@/services/plugins", () => ({
  storedManifest: (raw: unknown) => raw,
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: mocks.audit,
}));

import { runServerPluginCommandAs } from "@/actions/server-only/plugins";
import { type Actor, guestActor } from "@/lib/actor";

const serverId = "server-a";

function actor(role: "admin" | "moderator"): Actor {
  const claims = sessionClaimsSchema.parse({
    id: "user-1",
    login: "adm",
    displayName: "Adm",
    admin: false,
    // The shared lists hold every role that qualifies, so pick only the exact role
    permissions:
      role === "admin"
        ? serverPermissions.admin.map((p) => p.replace("id", serverId))
        : [`servers:${serverId}:moderator`],
  });
  return { userId: "user-1", login: "adm", displayName: "Adm", claims };
}

const row = (enabled: boolean) => ({
  enabled,
  plugin: { name: "match", source: "marketplace" },
  version: { manifest: { commands: ["lobby", "matchstart"] } },
});

describe("runServerPluginCommandAs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findPlugin.mockResolvedValue(row(true));
    mocks.runPluginCommand.mockResolvedValue({ handled: true });
  });

  it("runs a declared command as the actor's login and audits it", async () => {
    await runServerPluginCommandAs(actor("admin"), serverId, "p1", "lobby", [
      "a",
    ]);
    expect(mocks.runPluginCommand).toHaveBeenCalledWith(serverId, {
      pluginId: "p1",
      command: "lobby",
      args: ["a"],
      login: "adm",
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      "user-1",
      serverId,
      "server.plugins.command",
      { slug: "match", command: "lobby", args: ["a"] },
    );
  });

  it("rejects moderators and guests before reading the plugin", async () => {
    for (const who of [actor("moderator"), guestActor("x")]) {
      await expect(
        runServerPluginCommandAs(who, serverId, "p1", "lobby", []),
      ).rejects.toThrow();
    }
    expect(mocks.findPlugin).not.toHaveBeenCalled();
    expect(mocks.runPluginCommand).not.toHaveBeenCalled();
  });

  it("rejects undeclared commands and disabled plugins", async () => {
    await expect(
      runServerPluginCommandAs(actor("admin"), serverId, "p1", "nuke", []),
    ).rejects.toMatchObject({ name: "PluginCommandNotFound" });

    mocks.findPlugin.mockResolvedValue(row(false));
    await expect(
      runServerPluginCommandAs(actor("admin"), serverId, "p1", "lobby", []),
    ).rejects.toMatchObject({ name: "PluginDisabled" });
    expect(mocks.runPluginCommand).not.toHaveBeenCalled();
  });

  it("reports a plugin that isn't running without auditing", async () => {
    mocks.runPluginCommand.mockResolvedValue({ handled: false });
    await expect(
      runServerPluginCommandAs(actor("admin"), serverId, "p1", "lobby", []),
    ).rejects.toMatchObject({ name: "PluginNotRunning" });
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
