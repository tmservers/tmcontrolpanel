import { BUILTIN_COMMANDS } from "@tmcontrolpanel/shared";
import { describe, expect, it, vi } from "vitest";
import { CODRIVER_HELP } from "../../src/core/chat/codriver-command";
import { listCommands } from "../../src/core/chat/command-catalog";
import { STAFF_COMMANDS } from "../../src/core/chat/staff-commands";
import { SYSTEM_COMMAND_HELP } from "../../src/core/chat/system-commands";
import { GAME_HELP } from "../../src/core/game/game-windows";
import { definePlugin } from "../../src/core/plugins/sdk";
import { flush } from "../fakes/clock";
import { createHarness, player, serverRecord } from "../fakes/harness";

const systemServices = (role: "Admin" | "Moderator" | null = "Admin") => ({
  isAdmin: vi.fn(async () => true),
  staffRole: vi.fn(async () => role),
  checkDatabase: vi.fn(async () => {}),
  checkRedis: vi.fn(async () => {}),
});
const calls = (h: Awaited<ReturnType<typeof createHarness>>, method: string) =>
  h.session.calls.filter((call) => call.method === method);
const replies = (h: Awaited<ReturnType<typeof createHarness>>) =>
  calls(h, "ChatSendServerMessageToLogin").map((c) => c.params[0] as string);

describe("disabled built-in commands", () => {
  it.each(["Admin", "Moderator"] as const)(
    "skips //skip for a %s only when it is disabled",
    async (role) => {
      const off = await createHarness({
        server: { disabledCommands: ["//skip"] },
        systemCommands: systemServices(role),
        players: [player("p1")],
      });
      await off.chat("p1", "//skip");
      expect(calls(off, "NextMap")).toHaveLength(0);

      const on = await createHarness({
        server: { disabledCommands: [] },
        systemCommands: systemServices(role),
        players: [player("p1")],
      });
      await on.chat("p1", "//skip");
      expect(calls(on, "NextMap")).toHaveLength(1);
    },
  );

  it("gives a disabled /status no reply but still runs a plugin with that name", async () => {
    const handler = vi.fn();
    const plugin = definePlugin({
      id: "live",
      create: (ctx) => {
        ctx.command("status", handler);
        return {};
      },
    });
    const server = {
      disabledCommands: ["/status" as const],
      enableHelpCommand: false,
      plugins: [
        { pluginId: "live", name: "live", enabled: true, config: null },
      ],
    };
    const h = await createHarness({
      plugins: [plugin],
      server,
      systemCommands: systemServices(),
      players: [player("p1")],
    });
    await h.chat("p1", "/status");
    expect(replies(h).some((text) => text.includes("Connection:"))).toBe(false);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("still runs a disabled command from the panel", async () => {
    const h = await createHarness({
      server: { disabledCommands: ["//skip"] },
      systemCommands: systemServices(),
      players: [player("p1")],
    });
    const result = await h.runtime.executeCommand("/skip", [], "p1");
    expect(result.handled).toBe(true);
    expect(calls(h, "NextMap")).toHaveLength(1);
  });

  it("picks up a changed list without reconnecting", async () => {
    const h = await createHarness({
      systemCommands: systemServices(),
      players: [player("p1")],
    });
    h.servers.add(serverRecord({ disabledCommands: ["//skip"] }));
    await h.runtime.applyServerUpdate();
    await flush();

    expect(h.sessions).toHaveLength(1);
    await h.chat("p1", "//skip");
    expect(calls(h, "NextMap")).toHaveLength(0);
  });

  it("leaves disabled commands out of /help", async () => {
    const h = await createHarness({
      server: { disabledCommands: ["/ping", "/version"] },
      players: [player("p1")],
    });
    await h.chat("p1", "/help");
    const text = replies(h).join("\n");
    expect(text).toContain("/status");
    expect(text).not.toContain("/ping");
    expect(text).not.toContain("/version");
  });
});

describe("BUILTIN_COMMANDS", () => {
  it("matches the commands the panel registers", () => {
    const expected = [
      "/help",
      "/version",
      ...Object.keys(SYSTEM_COMMAND_HELP),
      ...Object.keys(GAME_HELP),
      "/commands",
      ...Object.keys(CODRIVER_HELP),
      ...Object.keys(STAFF_COMMANDS).map((name) => `//${name}`),
    ].map((name) => (name.startsWith("/") ? name : `/${name}`));
    expect([...BUILTIN_COMMANDS].sort()).toEqual([...new Set(expected)].sort());
  });
});

describe("command catalog with disabled commands", () => {
  it("hides disabled panel and staff entries", () => {
    const entries = listCommands({
      native: { help: "help", ping: "ping" },
      plugins: [],
      pluginName: (id) => id,
      role: "Admin",
      isDisabled: (command) => command === "/ping" || command === "//skip",
    });
    const usages = entries.map((entry) => entry.usage);
    expect(usages).toContain("/help");
    expect(usages).not.toContain("/ping");
    expect(usages.some((usage) => usage.startsWith("//skip"))).toBe(false);
    expect(usages.length).toBe(1 + Object.keys(STAFF_COMMANDS).length - 1);
  });
});
