import { togglePlugin } from "@/lib/controllers/requirements";
import { describe, expect, it } from "vitest";

const plugin = (id: string, requires?: string[]) => ({
  id,
  name: id,
  enabled: false,
  requires,
});

describe("plugin requirements", () => {
  const plugins = [
    plugin("records"),
    plugin("rankings", ["records"]),
    plugin("widget", ["rankings"]),
    plugin("other"),
  ];
  const toggle = (on: string[], id: string, value: boolean) =>
    [...togglePlugin(plugins, new Set(on), id, value)].sort();

  it("turns on what a plugin needs", () => {
    expect(toggle(["other"], "widget", true)).toEqual([
      "other",
      "rankings",
      "records",
      "widget",
    ]);
  });

  it("turns off what needs the plugin, but not what it needs", () => {
    expect(
      toggle(["records", "rankings", "widget", "other"], "records", false),
    ).toEqual(["other"]);
    expect(toggle(["records", "rankings"], "rankings", false)).toEqual([
      "records",
    ]);
  });

  it("handles plugins that need each other", () => {
    const pair = [plugin("a", ["b"]), plugin("b", ["a"])];
    expect([...togglePlugin(pair, new Set(), "a", true)].sort()).toEqual([
      "a",
      "b",
    ]);
  });
});
