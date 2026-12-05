import { packPlugin } from "@tmcontrolpanel/plugin-sdk/cli";
import { DEFAULT_THEME, type PluginCustomEvent } from "@tmcontrolpanel/shared";
import { createPluginPackage } from "@tmcontrolpanel/shared/plugin-package";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SANDBOX_LIMITS } from "../../src/core/plugins/sandbox/limits";
import { definePlugin, type PluginContext } from "../../src/core/plugins/sdk";
import { flush } from "../fakes/clock";
import {
  createHarness,
  packageRecord,
  player,
  pluginRecord,
  SERVER_ID,
  type Harness,
} from "../fakes/harness";

const EXAMPLE = fileURLToPath(
  new URL("../../../../packages/plugin-sdk/examples/hello", import.meta.url),
);

let outDir: string;
let hello: Uint8Array;

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), "tmcp-sandbox-"));
  hello = (await packPlugin(EXAMPLE, { outDir })).bytes;
});

afterAll(() => rmSync(outDir, { recursive: true, force: true }));

// A package around hand-written plugin code; the plugin reports through storage
function testPackage(
  code: string,
  manifest: Record<string, unknown> = {},
  templates: Record<string, string> = {},
): Uint8Array {
  return createPluginPackage({
    "tmcp-plugin.json": JSON.stringify({
      slug: "test-plugin",
      name: "Test plugin",
      version: "1.0.0",
      sdk: 1,
      description: "Test",
      author: "Tests",
      capabilities: ["storage"],
      ...manifest,
    }),
    "index.js": `globalThis.__tmcpRegister({ create(ctx) { ${code} } });`,
    ...Object.fromEntries(
      Object.entries(templates).map(([name, source]) => [
        `templates/${name}.hbs`,
        source,
      ]),
    ),
  });
}

const stored = (h: Harness, key: string, plugin = "test-plugin") =>
  h.pluginStorage.values.get(`${SERVER_ID}/plugin-${plugin}/${key}`)?.value;

const record = (h: Harness, name: string) =>
  h.servers.servers.get(SERVER_ID)!.plugins.find((p) => p.name === name)!;

const lastChatTo = (h: Harness) =>
  h.session.callsTo("ChatSendServerMessageToLogin").at(-1)?.params;

const WIDGET = `{{#extend "widget"}}{{#content "widget"}}<label text="{{ data.text }}" action="{{action "go"}}"/>{{/content}}{{/extend}}`;

describe("sandboxed plugins", () => {
  it("passes action args to sandboxed plugin handlers", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `ctx.action("take", (_answer, params) => ctx.storage.set("args", params.args));`,
          ),
        },
      ],
      players: [player("p1")],
    });

    await h.click("p1", "test-plugin:take|alpha|beta|");

    expect(stored(h, "args")).toEqual(["alpha", "beta", ""]);
  });

  it("copies live state into the sandbox once per entry", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(`
            ctx.on("playerConnect", (p) => {
              const first = ctx.live.activePlayers;
              const again = ctx.live.activePlayers;
              ctx.storage.set("seen-" + p.login, { same: first === again, count: again.length });
            });`),
        },
      ],
      players: [player("p1")],
    });

    h.world.players.push(player("p2"));
    await h.callback("ManiaPlanet.PlayerConnect", ["p2", false]);
    h.world.players.push(player("p3"));
    await h.callback("ManiaPlanet.PlayerConnect", ["p3", false]);

    // Within one entry the copy is reused; the next entry sees the new player
    const p2 = stored(h, "seen-p2") as { same: boolean; count: number };
    const p3 = stored(h, "seen-p3") as { same: boolean; count: number };
    expect(p2.same).toBe(true);
    expect(p3.same).toBe(true);
    expect(p3.count).toBe(p2.count + 1);
  });

  it("runs the example plugin end to end", async () => {
    const h = await createHarness({
      packages: [{ bytes: hello }],
      players: [player("p1")],
    });
    expect(h.runtime.plugins.loadedIds()).toContain("hello");

    const xml = h.session.lastManialink("plg.hello.greeting");
    expect(xml).toContain("Welcome! 0 greetings so far");
    expect(xml).toContain('action="hello:wave"');

    await h.chat("p1", "/hello");
    expect(lastChatTo(h)).toEqual(["Welcome Nick p1! (greeting #1)", "p1"]);
    expect(stored(h, "greetings:p1", "hello")).toBe(1);

    await h.click("p1", "hello:wave");
    expect(lastChatTo(h)).toEqual(["Welcome Nick p1! (greeting #2)", "p1"]);
    expect(h.session.lastManialink("plg.hello.greeting")).toContain(
      "Welcome! 2 greetings so far",
    );

    // Without the prefix the action belongs to nobody
    await h.click("p1", "wave");
    expect(stored(h, "greetings:p1", "hello")).toBe(2);
  });

  it("applies config changes and the config schema defaults", async () => {
    const h = await createHarness({
      packages: [{ bytes: hello, config: { greeting: "Hoi" } }],
      players: [player("p1")],
    });
    expect(h.session.lastManialink("plg.hello.greeting")).toContain(
      "Hoi! 0 greetings",
    );

    record(h, "hello").config = { greeting: "Moin", showWidget: false };
    await h.runtime.refreshPlugins();
    expect(h.runtime.manialinks.displayedIds()).not.toContain(
      "plg.hello.greeting",
    );

    await h.chat("p1", "/hello");
    expect(lastChatTo(h)).toEqual(["Moin Nick p1! (greeting #1)", "p1"]);
  });

  it("uses the manifest hideUiModules setting and its default", async () => {
    const bytes = testPackage("", {
      sdk: 7,
      configSchema: {
        type: "object",
        properties: { hideNativeRecords: { type: "boolean", default: true } },
      },
      hideUiModules: { modules: ["Race_Record"], setting: "hideNativeRecords" },
    });
    const h = await createHarness({ packages: [{ bytes }] });
    expect(h.runtime.plugins.hiddenUiModules()).toEqual(["Race_Record"]);

    record(h, "test-plugin").config = { hideNativeRecords: false };
    await h.runtime.refreshPlugins();
    expect(h.runtime.plugins.hiddenUiModules()).toEqual([]);

    record(h, "test-plugin").config = {};
    await h.runtime.refreshPlugins();
    expect(h.runtime.plugins.hiddenUiModules()).toEqual(["Race_Record"]);
  });

  it("answers /help with the manifest help text", async () => {
    const h = await createHarness({
      packages: [{ bytes: hello }],
      players: [player("p1")],
    });
    await h.chat("p1", "/help hello");
    expect(lastChatTo(h)).toEqual([
      "/hello - the server says hi and tells you how often it did",
      "p1",
    ]);
    await h.chat("p1", "/help");
    expect(String(lastChatTo(h)?.[0])).toContain("hello");
  });

  it("only grants what the admin consented to", async () => {
    const h = await createHarness({
      packages: [{ bytes: hello, granted: ["ui", "storage"] }],
      players: [player("p1")],
    });
    await h.chat("p1", "/hello");
    expect(h.session.callsTo("ChatSendServerMessageToLogin")).toHaveLength(0);
    // It got as far as storage before the chat call failed
    expect(stored(h, "greetings:p1", "hello")).toBe(1);
  });

  it("keeps plugins to their GBX allowlist", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(`
            const attempt = async (key, fn) => {
              try { await ctx.storage.set(key, await fn()); }
              catch (error) { await ctx.storage.set(key, error.name + ": " + error.message); }
            };
            return { async start() {
              await attempt("map", async () => (await ctx.gbx.call("GetCurrentMapInfo")).UId);
              await attempt("raw-page", () => ctx.gbx.call("SendDisplayManialinkPage", "<x/>", 0, false));
              await attempt("kick", () => ctx.gbx.call("Kick", "p1"));
              await attempt("script-read", () => ctx.gbx.callScript("Trackmania.GetScores"));
              await attempt("script-write", () => ctx.gbx.callScript("Trackmania.SetPlayerPoints", "p1"));
            } };`),
        },
      ],
    });
    expect(stored(h, "map")).toBe("map-a-uid");
    expect(stored(h, "raw-page")).toBe(
      "CapabilityError: The plugin may not call SendDisplayManialinkPage",
    );
    expect(stored(h, "kick")).toBe(
      "CapabilityError: The plugin may not call Kick",
    );
    expect(stored(h, "script-read")).toBe(null);
    expect(stored(h, "script-write")).toMatch(
      /needs the "mode:control" capability/,
    );
    expect(h.session.callsTo("Kick")).toHaveLength(0);
  });

  it("refuses pages that use another id or more than one manialink", async () => {
    const spoof = `<manialink id="map-info-widget" version="3"></manialink>`;
    const nested = `{{#extend "manialink"}}{{#content "content"}}</manialink><manialink id="map-info-widget">{{/content}}{{/extend}}`;
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `const show = async (key, template) => {
               try { ctx.ui.widget({ id: key, template, withUpdate: false }).display(); await ctx.storage.set(key, "shown"); }
               catch (error) { await ctx.storage.set(key, error.message); }
             };
             return { async start() {
               await show("spoof", "spoof");
               await show("nested", "nested");
               await show("fine", "fine");
             } };`,
            { capabilities: ["ui", "storage"] },
            { spoof, nested, fine: WIDGET },
          ),
        },
      ],
    });
    expect(stored(h, "spoof")).toBe(
      'The manialink id must be "plg.test-plugin.spoof"',
    );
    expect(stored(h, "nested")).toBe(
      "A page must contain exactly one <manialink> element",
    );
    expect(stored(h, "fine")).toBe("shown");
    expect(h.session.sentManialinkIds()).not.toContain("map-info-widget");
    expect(h.session.sentManialinkIds()).toContain("plg.test-plugin.fine");
  });

  it("gives templates and update pages the theme colors", async () => {
    const themed = `{{#extend "widget"}}{{#content "widget"}}<quad bgcolor="{{ @theme.quad.background }}"/>{{/content}}{{/extend}}`;
    const update = `{{#extend "manialink"}}{{#content "content"}}<label textcolor="{{ @theme.label.foregroundMuted }}"/>{{/content}}{{/extend}}`;
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `return { start() { ctx.ui.widget({ id: "themed", template: "themed" }).display(); } };`,
            { capabilities: ["ui"] },
            { themed, "themed-update": update },
          ),
        },
      ],
    });
    const pages = h.session.sent
      .map((call) => String(call.params[0]))
      .join("\n");
    expect(pages).toContain(
      `<quad bgcolor="${DEFAULT_THEME.quad.background}"/>`,
    );
    expect(pages).toContain(
      `<label textcolor="${DEFAULT_THEME.label.foregroundMuted}"/>`,
    );
  });

  it("re-renders plugin pages when the server's theme changes", async () => {
    const themed = `{{#extend "widget"}}{{#content "widget"}}<quad bgcolor="{{ @theme.quad.background }}"/>{{/content}}{{/extend}}`;
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `return { start() { ctx.ui.widget({ id: "themed", template: "themed", withUpdate: false }).display(); } };`,
            { capabilities: ["ui"] },
            { themed },
          ),
        },
      ],
    });
    h.session.sent.length = 0;
    h.servers.servers.get(h.runtime.serverId)!.theme = {
      ...DEFAULT_THEME,
      quad: { ...DEFAULT_THEME.quad, background: "0A0" },
    };

    await h.runtime.applyServerUpdate();
    await flush();

    const pages = h.session.sent
      .map((call) => String(call.params[0]))
      .join("\n");
    expect(pages).toContain('<quad bgcolor="0A0"/>');
    expect(h.runtime.state.theme.quad.background).toBe("0A0");
  });

  it("warns when a plugin command hangs and keeps the plugin enabled", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `ctx.command("spin", () => { for (;;) {} }); return {};`,
            { commands: ["spin"] },
          ),
        },
      ],
      players: [player("p1")],
    });
    expect(h.runtime.plugins.loadedIds()).toContain("test-plugin");

    await h.chat("p1", "/spin");
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(record(h, "test-plugin").enabled).toBe(true);
    expect(h.runtime.plugins.loadedIds()).toContain("test-plugin");
    expect(h.notifications.created.map((n) => [n.type, n.description])).toEqual(
      [
        [
          "pluginWarning",
          "The plugin ran longer than its time limit (command /spin)",
        ],
      ],
    );
  });

  it("throttles repeated slow plugin warnings for ten minutes", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `ctx.command("spin", () => { for (;;) {} }); return {};`,
            { commands: ["spin"] },
          ),
        },
      ],
      players: [player("p1")],
      sandboxLimits: {
        ...DEFAULT_SANDBOX_LIMITS,
        entryMs: 20,
        cpuPerMinuteMs: 60_000,
      },
    });

    await h.chat("p1", "/spin");
    await h.chat("p1", "/spin");
    await h.chat("p1", "/spin");
    expect(h.notifications.created).toHaveLength(1);

    await h.clock.advance(10 * 60 * 1000 + 1);
    await h.chat("p1", "/spin");

    expect(h.notifications.created.map((n) => [n.type, n.description])).toEqual(
      [
        [
          "pluginWarning",
          "The plugin ran longer than its time limit (command /spin)",
        ],
        [
          "pluginWarning",
          "The plugin ran longer than its time limit (command /spin). 2 more since the last warning.",
        ],
      ],
    );
  });

  it("disables a plugin that exceeds its CPU budget", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `ctx.command("spin", () => { for (;;) {} }); return {};`,
            { commands: ["spin"] },
          ),
        },
      ],
      players: [player("p1")],
      sandboxLimits: {
        ...DEFAULT_SANDBOX_LIMITS,
        entryMs: 20,
        cpuPerMinuteMs: 50,
      },
    });

    await h.chat("p1", "/spin");
    await h.chat("p1", "/spin");
    await h.chat("p1", "/spin");

    expect(record(h, "test-plugin").enabled).toBe(false);
    expect(
      h.notifications.created.some(
        (n) =>
          n.type === "pluginDisabled" &&
          n.description?.toLowerCase().includes("cpu"),
      ),
    ).toBe(true);
  });

  it("turns off a plugin that hangs while loading or runs out of memory", async () => {
    const limits = {
      ...DEFAULT_SANDBOX_LIMITS,
      loadMs: 50,
      memoryBytes: 8 * 1024 * 1024,
    };
    const hang = await createHarness({
      packages: [{ bytes: testPackage(`for (;;) {}`) }],
      sandboxLimits: limits,
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(record(hang, "test-plugin").enabled).toBe(false);

    const hog = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `const a = []; for (;;) a.push({ n: a.length, s: "x" + a.length }); return {};`,
          ),
        },
      ],
      sandboxLimits: { ...limits, loadMs: 5000 },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(record(hog, "test-plugin").enabled).toBe(false);
    expect(hog.notifications.created[0]?.description).toMatch(
      /more memory than its limit/,
    );
  });

  it("turns off a plugin that keeps throwing", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `ctx.command("boom", () => { throw new Error("nope"); }); return {};`,
            { commands: ["boom"] },
          ),
        },
      ],
      players: [player("p1")],
      sandboxLimits: { ...DEFAULT_SANDBOX_LIMITS, errorsPerMinute: 3 },
    });
    for (let i = 0; i < 3; i++) await h.chat("p1", "/boom");
    expect(record(h, "test-plugin").enabled).toBe(true);
    await h.chat("p1", "/boom");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(record(h, "test-plugin").enabled).toBe(false);
    expect(h.notifications.created[0]?.description).toMatch(
      /kept failing \(command \/boom: nope\)/,
    );
  });

  it("only registers manifest commands and plugin events", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(`
            const attempt = (key, fn) => { try { fn(); return ctx.storage.set(key, "ok"); } catch (error) { return ctx.storage.set(key, error.message); } };
            return { async start() {
              await attempt("command", () => ctx.command("admin", () => {}));
              await attempt("answers", () => ctx.on("playerManialinkPageAnswer", () => {}));
              await attempt("finish", () => ctx.on("finish", () => {}));
            } };`),
        },
      ],
    });
    expect(stored(h, "command")).toBe(
      "/admin is not one of the commands in the manifest",
    );
    expect(stored(h, "answers")).toBe(
      'Unknown event "playerManialinkPageAnswer"',
    );
    expect(stored(h, "finish")).toBe("ok");
  });

  it("delivers plugin events to other plugins and the service", async () => {
    const emitter = testPackage(
      `ctx.command("score", (args, login) => ctx.emit("point", { login, points: Number(args[0]) }));
       ctx.on("probe:hello", (payload) => ctx.storage.set("from-probe", payload));
       return {};`,
      { slug: "scorer", commands: ["score"] },
    );
    const listener = testPackage(
      `let all = 0;
       ctx.on("scorer:point", (payload, source) => ctx.storage.set("point", { payload, source }));
       ctx.on("scorer:*", () => ctx.storage.set("all", ++all));
       ctx.on("other:point", () => ctx.storage.set("other", true));
       return {};`,
      { slug: "listener" },
    );
    let probeCtx: PluginContext | undefined;
    const probe = definePlugin({
      id: "probe",
      create: (ctx) => {
        probeCtx = ctx;
        return {};
      },
    });
    const seen: PluginCustomEvent[] = [];
    const h = await createHarness({
      plugins: [probe],
      server: { plugins: [pluginRecord("probe")] },
      packages: [{ bytes: emitter }, { bytes: listener }],
      players: [player("p1")],
    });
    h.runtime.events.on("pluginEvent", (event) => void seen.push(event));

    await h.chat("p1", "/score 3");
    await flush();
    expect(stored(h, "point", "listener")).toEqual({
      payload: { login: "p1", points: 3 },
      source: { plugin: "scorer", name: "point" },
    });
    expect(stored(h, "all", "listener")).toBe(1);
    expect(stored(h, "other", "listener")).toBeUndefined();
    expect(seen).toEqual([
      { plugin: "scorer", name: "point", payload: { login: "p1", points: 3 } },
    ]);

    // Service code emits the same way
    probeCtx!.emit("hello", "hi");
    await flush();
    expect(stored(h, "from-probe", "scorer")).toBe("hi");
  });

  it("validates emitted events", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(`
            const attempt = (key, fn) => { try { fn(); return ctx.storage.set(key, "ok"); } catch (error) { return ctx.storage.set(key, error.message); } };
            return { async start() {
              await attempt("name", () => ctx.emit("no spaces"));
              await attempt("size", () => ctx.emit("big", "x".repeat(70 * 1024)));
              await attempt("key", () => ctx.on("not-a-key", () => {}));
              await attempt("ok", () => ctx.emit("fine", [1, 2]));
            } };`),
        },
      ],
    });
    expect(stored(h, "name")).toBe(
      "Event names use 1-64 letters, digits, - _ and .",
    );
    expect(stored(h, "size")).toBe("Event payloads may be at most 64 KB");
    expect(stored(h, "key")).toBe('Unknown event "not-a-key"');
    expect(stored(h, "ok")).toBe("ok");
  });

  it("delivers named GBX and mode script callbacks, and protects private callbacks", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(`
          ctx.on("gbx:ManiaPlanet.PlayerCheckpoint", (payload, name) => ctx.storage.set("checkpoint", { payload, name }));
          ctx.on("gbx:Trackmania.Event.WayPoint", (payload, name) => ctx.storage.set("waypoint", { payload, name }));
          ctx.on("gbx:*", (payload, name) => ctx.storage.set("all:" + name, payload));
          return {};`),
        },
      ],
    });

    await h.callback("ManiaPlanet.PlayerCheckpoint", ["p1", 3]);
    await h.script("Trackmania.Event.WayPoint", {
      login: "p1",
      racetime: 1234,
    });
    await h.callback("ManiaPlanet.PlayerManialinkPageAnswer", [
      1,
      "p1",
      "secret",
      [],
    ]);
    await h.callback("ManiaPlanet.TunnelDataReceived", ["p1", "secret"]);

    expect(stored(h, "checkpoint")).toEqual({
      payload: ["p1", 3],
      name: "ManiaPlanet.PlayerCheckpoint",
    });
    expect(stored(h, "waypoint")).toEqual({
      payload: { login: "p1", racetime: 1234 },
      name: "Trackmania.Event.WayPoint",
    });
    expect(stored(h, "all:ManiaPlanet.PlayerCheckpoint")).toEqual(["p1", 3]);
    expect(stored(h, "all:Trackmania.Event.WayPoint")).toEqual({
      login: "p1",
      racetime: 1234,
    });
    expect(
      stored(h, "all:ManiaPlanet.PlayerManialinkPageAnswer"),
    ).toBeUndefined();
    expect(stored(h, "all:ManiaPlanet.TunnelDataReceived")).toBeUndefined();
  });

  it("reports guest exceptions with plugin context and bounded extra", async () => {
    const reports: {
      error: unknown;
      context: {
        tags: Record<string, string>;
        extra?: Record<string, unknown>;
      };
    }[] = [];
    const h = await createHarness({
      errors: {
        captureException: (error, context) => reports.push({ error, context }),
      },
      packages: [
        {
          bytes: testPackage(
            `
          const guestError = new Error("broken"); guestError.name = "GuestError";
          ctx.captureException(guestError, { key: "value" });
          ctx.captureException(new Error("ignored"), { value: "x".repeat(5000) });
          return {};`,
            { version: "2.3.4" },
          ),
        },
      ],
    });

    expect(reports).toHaveLength(2);
    expect(reports[0]).toMatchObject({
      error: expect.objectContaining({
        name: "GuestError",
        message: "broken",
        stack: expect.stringMatching(/^GuestError: broken\n/),
      }),
      context: {
        tags: {
          source: "plugin",
          pluginVersion: "2.3.4",
          plugin: "test-plugin",
          serverId: SERVER_ID,
        },
        extra: { key: "value" },
      },
    });
    expect(reports[1]?.context.extra).toBeUndefined();
    expect(record(h, "test-plugin").enabled).toBe(true);
  });

  it("drops captureException reports after the burst without disabling the plugin", async () => {
    const reports: unknown[] = [];
    const h = await createHarness({
      errors: { captureException: (error) => reports.push(error) },
      packages: [
        {
          bytes: testPackage(`
          for (let i = 0; i < 15; i++) ctx.captureException({ message: "report " + i });
          return {};`),
        },
      ],
    });

    expect(reports).toHaveLength(10);
    expect(record(h, "test-plugin").enabled).toBe(true);
    expect(h.runtime.plugins.loadedIds()).toContain("test-plugin");
  });

  it("runs timers on the service clock and stops them on unload", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(`
            let ticks = 0;
            ctx.setTimeout(() => ctx.storage.set("once", true), 1000);
            ctx.setInterval(() => ctx.storage.set("ticks", ++ticks), 500);
            return {};`),
        },
      ],
    });
    await h.clock.advance(1500);
    expect(stored(h, "once")).toBe(true);
    expect(stored(h, "ticks")).toBe(3);

    record(h, "test-plugin").enabled = false;
    await h.runtime.refreshPlugins();
    expect(h.clock.pendingTimers()).toBe(0);
  });

  it("closes a window for its own player only", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `return { start() {
               ctx.ui.window({ id: "win", template: "win", login: "p1", title: "Hi",
                 onClose: () => ctx.storage.set("closed", true) }).display();
             } };`,
            { capabilities: ["ui", "storage"] },
            {
              win: `{{#extend "window"}}{{#content "window"}}<label text="{{ title }}"/>{{/content}}{{/extend}}`,
              "win-update": `{{#extend "manialink"}}{{/extend}}`,
            },
          ),
        },
      ],
      players: [player("p1"), player("p2")],
    });
    expect(h.runtime.manialinks.displayedIds("p1")).toContain(
      "plg.test-plugin.win",
    );

    await h.click("p2", "close-window-plg.test-plugin.win");
    expect(h.runtime.manialinks.displayedIds("p1")).toContain(
      "plg.test-plugin.win",
    );

    await h.click("p1", "close-window-plg.test-plugin.win");
    expect(h.runtime.manialinks.displayedIds("p1")).not.toContain(
      "plg.test-plugin.win",
    );
    expect(stored(h, "closed")).toBe(true);
  });

  it("enforces storage limits and lists keys", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(`return { async start() {
            await ctx.storage.set("a:1", 1);
            await ctx.storage.set("a:2", 2);
            await ctx.storage.set("b:1", 3);
            await ctx.storage.set("keys", await ctx.storage.keys("a:"));
            try { await ctx.storage.set("big", "x".repeat(70000)); }
            catch (error) { await ctx.storage.set("big-error", error.message); }
            try { await ctx.storage.set("has space", 1); }
            catch (error) { await ctx.storage.set("key-error", error.name); }
          } };`),
        },
      ],
    });
    expect(stored(h, "keys")).toEqual(["a:1", "a:2"]);
    expect(stored(h, "big")).toBeUndefined();
    expect(stored(h, "big-error")).toBe("A value may be at most 64 KB");
    expect(stored(h, "key-error")).toBe("ValidationError");
  });

  it("only lets plugins reach the hosts they declared", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `const attempt = async (key, url, init) => {
               try { const res = await ctx.http.fetch(url, init); await ctx.storage.set(key, res.json()); }
               catch (error) { await ctx.storage.set(key, error.message); }
             };
             return { async start() {
               await attempt("ok", "https://api.example.com/v1/x?y=1", { method: "POST", body: "hi", headers: { "X-Key": "k" } });
               await attempt("other", "https://evil.example.com/");
               await attempt("plain", "http://api.example.com/");
               await attempt("port", "https://api.example.com:8443/");
               await attempt("header", "https://api.example.com/", { headers: { Host: "evil" } });
             } };`,
            { capabilities: ["storage", "http:api.example.com"] },
          ),
        },
      ],
    });
    h.http.response = { status: 200, headers: {}, body: '{"answer":42}' };
    expect(stored(h, "ok")).toEqual({});
    expect(h.http.requests).toHaveLength(1);
    expect(h.http.requests[0]).toMatchObject({
      url: "https://api.example.com/v1/x?y=1",
      method: "POST",
      body: "hi",
      headers: { "x-key": "k" },
    });
    expect(stored(h, "other")).toBe(
      'The plugin did not declare "http:evil.example.com"',
    );
    expect(stored(h, "plain")).toBe("Only https:// URLs are allowed");
    expect(stored(h, "port")).toBe("Only the default HTTPS port is allowed");
    expect(stored(h, "header")).toBe("Header Host is not allowed");
  });

  it("reloads a plugin when another version is installed", async () => {
    const v1 = testPackage(
      `return { start: () => ctx.storage.set("version", 1) };`,
    );
    const v2 = testPackage(
      `return { start: () => ctx.storage.set("version", 2) };`,
      { version: "2.0.0" },
    );
    const h = await createHarness({ packages: [{ bytes: v1 }] });
    expect(stored(h, "version")).toBe(1);

    const next = packageRecord({ bytes: v2 });
    h.pluginPackages.packages.set(next.package!.versionId, v2);
    record(h, "test-plugin").package = next.package;
    await h.runtime.refreshPlugins();
    expect(stored(h, "version")).toBe(2);
    expect(h.runtime.plugins.loadedIds()).toEqual(["test-plugin"]);
  });

  it("doesn't load a package whose templates don't compile", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `return {};`,
            {},
            { broken: "{{#if open}}never closed" },
          ),
        },
      ],
    });
    expect(h.runtime.plugins.loadedIds()).toEqual([]);
  });

  it("refuses a stored package that doesn't match its checksum", async () => {
    const h = await createHarness({ packages: [{ bytes: hello }] });
    const tampered = testPackage(`return {};`, { slug: "hello" });
    h.pluginPackages.packages.set(
      record(h, "hello").package!.versionId,
      tampered,
    );
    record(h, "hello").package!.grantedCapabilities = ["ui"];
    await h.runtime.reloadPlugins();
    // The cached copy of the original package is still what runs
    expect(h.runtime.plugins.loadedIds()).toContain("hello");
  });

  it("renders the built-in table partial and prefixes its available actions", async () => {
    const table = {
      width: 20,
      rowHeight: 4,
      textY: -2,
      pagerY: -13,
      columns: [{ title: "Player", x: 1, width: 8, halign: "left" }],
      rows: [
        {
          y: -4,
          odd: false,
          cells: [{ text: "Ada", color: null, x: 1, width: 8, halign: "left" }],
        },
      ],
      page: 1,
      pages: 2,
      total: 2,
      from: 1,
      to: 1,
      hasPrev: false,
      hasNext: true,
      empty: "Empty",
    };
    const template = `{{#extend "window"}}{{#content "window"}}{{> components/table table=data.table pos="0 -9" prev=(action "page-prev") next=(action "page-next")}}{{/content}}{{/extend}}`;
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(
            `return { start() { ctx.ui.window({ id: "table", template: "table", login: "p1", title: "Table", withUpdate: false, data: ${JSON.stringify({ table })} }).display(); } };`,
            { sdk: 5, capabilities: ["ui"] },
            { table: template },
          ),
        },
      ],
      players: [player("p1")],
    });
    const page = h.session.lastManialink("plg.test-plugin.table")!;
    expect(page).toContain("Player");
    expect(page).toContain("Ada");
    expect(page).toContain('action="test-plugin:page-next"');
    expect(page).not.toContain('action="test-plugin:page-prev"');
  });

  it("bridges admin checks and admin-only action buttons", async () => {
    const h = await createHarness({
      players: [player("x")],
      systemCommands: {
        isAdmin: async (_serverId, login) => login === "x",
        checkDatabase: async () => {},
        checkRedis: async () => {},
      },
      packages: [
        {
          bytes: testPackage(
            `
        return { async start() {
          await ctx.storage.set("admin", await ctx.players.isAdmin("x"));
          ctx.ui.addButton({ name: "staff", icon: "S", action: "staff", adminOnly: true });
        } };`,
            { sdk: 5, capabilities: ["ui", "storage"] },
          ),
        },
      ],
    });
    expect(stored(h, "admin")).toBe(true);
    expect(record(h, "test-plugin").enabled).toBe(true);
    const bars = h.session.sent.filter(
      (s) =>
        s.method.startsWith("SendDisplayManialinkPage") &&
        String(s.params.at(-3)).includes('id="action-group-widget"'),
    );
    const toAdmin = bars.filter(
      (s) => s.method.endsWith("ToLogin") && s.params[0] === "x",
    );
    expect(String(toAdmin.at(-1)?.params[1])).toContain("test-plugin:staff");
    const broadcast = bars.filter((s) => !s.method.endsWith("ToLogin"));
    expect(
      broadcast.every(
        (s) => !String(s.params[0]).includes("test-plugin:staff"),
      ),
    ).toBe(true);
  });
});

describe("records:read", () => {
  const listing = `const attempt = async (key, fn) => {
       try { await ctx.storage.set(key, await fn()); }
       catch (error) { await ctx.storage.set(key, error.message); }
     };
     ctx.action("top", async () => {
       await attempt("top", () => ctx.records.top("map-a", 2));
       for (const limit of [0, 101, 2.5])
         await attempt("limit-" + limit, () => ctx.records.top("map-a", limit));
     });`;

  it("returns top records and rejects invalid limits", async () => {
    const h = await createHarness({
      packages: [
        {
          bytes: testPackage(listing, {
            sdk: 7,
            capabilities: ["storage", "records:read"],
          }),
        },
      ],
      players: [player("p1")],
    });
    h.records.playerRecords = [
      { login: "a", time: 1000, nickName: "A" },
      { login: "b", time: 2000, nickName: "B" },
    ];
    await h.click("p1", "test-plugin:top");
    expect(stored(h, "top")).toEqual(h.records.playerRecords);
    for (const limit of [0, 101, 2.5])
      expect(stored(h, `limit-${limit}`)).toBe(
        "limit must be an integer from 1 to 100",
      );
  });

  it("requires records:read", async () => {
    const h = await createHarness({
      packages: [
        { bytes: testPackage(listing, { sdk: 7, capabilities: ["storage"] }) },
      ],
      players: [player("p1")],
    });
    await h.click("p1", "test-plugin:top");
    expect(stored(h, "top")).toMatch(/records:read/);
  });
});

describe("files:read", () => {
  // Lists on an action, so each test can fill the fake file manager first
  const listing = `const attempt = async (key, list) => {
       try { await ctx.storage.set(key, await list()); }
       catch (error) { await ctx.storage.set(key, error.message); }
     };
     ctx.action("list", async () => {
       await attempt("scripts", () => ctx.files.scripts());
       await attempt("maps", () => ctx.files.maps());
     });`;

  const setup = (capabilities = ["storage", "files:read"]) =>
    createHarness({
      packages: [{ bytes: testPackage(listing, { sdk: 6, capabilities }) }],
      players: [player("p1")],
    });

  it("lists the server's scripts and maps through the file manager", async () => {
    const h = await setup();
    h.files.scripts = ["Modes/Custom.Script.txt"];
    h.files.maps = ["Campaign/A01.Map.Gbx"];
    await h.click("p1", "test-plugin:list");
    expect(h.files.calls).toEqual([
      `scripts:${SERVER_ID}`,
      `maps:${SERVER_ID}`,
    ]);
    expect(stored(h, "scripts")).toEqual(["Modes/Custom.Script.txt"]);
    expect(stored(h, "maps")).toEqual(["Campaign/A01.Map.Gbx"]);
  });

  it("refuses plugins that didn't declare files:read", async () => {
    const h = await setup(["storage"]);
    await h.click("p1", "test-plugin:list");
    expect(h.files.calls).toEqual([]);
    expect(stored(h, "scripts")).toBe(
      'The plugin did not declare the "files:read" capability',
    );
  });

  it("passes file manager failures on to the plugin", async () => {
    const h = await setup();
    h.files.fail = true;
    await h.click("p1", "test-plugin:list");
    expect(stored(h, "scripts")).toBe("This server has no file manager");
  });
});
