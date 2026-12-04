import {
  DEFAULT_HOTKEY_SETTINGS,
  HOTKEY_ACTIONS,
  comboFromEvent,
  findConflicts,
  formatBinding,
  formatBindingText,
  hotkeySettingsSchema,
  matchSequence,
  normalizeBinding,
  parseBinding,
  parseCombo,
  readHotkeySettings,
  resolveBindings,
} from "@/lib/hotkeys";
import { describe, expect, it } from "vitest";

const empty = () =>
  Object.fromEntries(HOTKEY_ACTIONS.map(({ id }) => [id, null])) as Record<
    (typeof HOTKEY_ACTIONS)[number]["id"],
    string | null
  >;
const combo = (
  key: string,
  mods: Partial<{
    ctrl: boolean;
    alt: boolean;
    shift: boolean;
    meta: boolean;
  }> = {},
) => ({ ctrl: false, alt: false, shift: false, meta: false, key, ...mods });

describe("hotkey parsing and formatting", () => {
  it("parses combos and sequences with explicit platforms", () => {
    expect(parseCombo("ctrl+k", false)).toEqual(combo("k", { ctrl: true }));
    expect(parseCombo("Ctrl+Space", true)).toEqual(
      combo("space", { ctrl: true }),
    );
    expect(parseCombo("mod+k", false)).toEqual(combo("k", { ctrl: true }));
    expect(parseCombo("mod+k", true)).toEqual(combo("k", { meta: true }));
    expect(parseBinding("g m", false)).toEqual([combo("g"), combo("m")]);
    expect(parseBinding("g m x", false)).toBeNull();
    for (const bad of ["ctrl+", "ctrl+shift", "foo+k", "ctrl+ctrl+k"])
      expect(parseCombo(bad, false)).toBeNull();
    expect(parseCombo("ctrl++", false)).toEqual(combo("+", { ctrl: true }));
    expect(parseCombo("?", false)).toEqual(combo("?"));
  });
  it("normalizes and formats for PC and Mac", () => {
    expect(normalizeBinding("Shift+Ctrl+K", false)).toBe("ctrl+shift+k");
    expect(formatBinding("ctrl+shift+k", false)).toEqual([
      ["Ctrl", "Shift", "K"],
    ]);
    expect(formatBinding("ctrl+shift+k", true)).toEqual([["⌃", "⇧", "K"]]);
    expect(formatBindingText("ctrl+k g", false)).toBe("Ctrl+K then G");
    expect(formatBindingText("mod+k", true)).toBe("⌘K");
  });
});
describe("events and resolution", () => {
  it("normalizes keyboard events", () => {
    const ev = (key: string, code = "", more: Partial<KeyboardEvent> = {}) =>
      comboFromEvent({
        key,
        code,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        ...more,
      });
    expect(ev("Shift")).toBeNull();
    expect(ev(" ")).toEqual(combo("space"));
    expect(ev("?", "", { shiftKey: true })).toEqual(combo("?"));
    expect(ev("˜", "KeyN", { altKey: true })).toEqual(
      combo("n", { alt: true }),
    );
  });
  it("matches sequences and skips disabled bindings", () => {
    const b = empty();
    b.help = "k";
    b["server.maps"] = "g m";
    b["server.live"] = null;
    expect(matchSequence([combo("k")], b, false)).toEqual({
      type: "match",
      id: "help",
    });
    expect(matchSequence([combo("g")], b, false)).toEqual({ type: "pending" });
    expect(matchSequence([combo("g"), combo("m")], b, false)).toEqual({
      type: "match",
      id: "server.maps",
    });
    expect(matchSequence([combo("z")], b, false)).toEqual({ type: "none" });
  });
  it("reports equal and prefix conflicts both ways", () => {
    const b = empty();
    b.help = "k";
    b["palette.commands"] = "k";
    b["nav.dashboard"] = "g";
    b["nav.players"] = "g m";
    b["nav.plugins"] = "x";
    const c = findConflicts(b, false);
    expect(c.get("help")).toContain("palette.commands");
    expect(c.get("palette.commands")).toContain("help");
    expect(c.get("nav.dashboard")).toContain("nav.players");
    expect(c.get("nav.players")).toContain("nav.dashboard");
    expect(c.has("nav.plugins")).toBe(false);
  });
  it("resolves defaults, overrides, and disables", () => {
    expect(resolveBindings(undefined).help).toBe("?");
    const b = empty();
    b.help = "ctrl+h";
    b["palette.commands"] = null;
    expect(resolveBindings({ enabled: true, bindings: b }).help).toBe("ctrl+h");
    expect(
      resolveBindings({ enabled: true, bindings: b })["palette.commands"],
    ).toBeNull();
  });
});
describe("stored settings", () => {
  it("reads defensively", () => {
    expect(readHotkeySettings(null)).toEqual(DEFAULT_HOTKEY_SETTINGS);
    expect(
      readHotkeySettings({
        bindings: {
          help: "?",
          unknown: "k",
          "nav.dashboard": "bad+key",
          "nav.players": null,
        },
      }),
    ).toEqual({ enabled: true, bindings: { help: "?", "nav.players": null } });
    expect(readHotkeySettings({ enabled: false }).enabled).toBe(false);
    expect(readHotkeySettings({ enabled: 0 }).enabled).toBe(true);
  });
  it("schema rejects invalid bindings and action ids", () => {
    expect(
      hotkeySettingsSchema.safeParse({
        enabled: true,
        bindings: { help: "bad+key" },
      }).success,
    ).toBe(false);
    expect(
      hotkeySettingsSchema.safeParse({ enabled: true, bindings: { wat: "k" } })
        .success,
    ).toBe(false);
  });
});
