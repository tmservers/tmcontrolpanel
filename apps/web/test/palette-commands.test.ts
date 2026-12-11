import { describe, expect, it, vi } from "vitest";

vi.mock("@/actions/gbx/game", () => ({}));
vi.mock("@/actions/plugins", () => ({}));
vi.mock("@/actions/database/server-plugins", () => ({}));

import { parseSettingValue } from "@/components/hotkeys/palette-commands";

const desc = (Type: string) => ({ Name: "S_X", Desc: "", Type, Default: "" });

describe("parseSettingValue", () => {
  it("parses integers and rejects decimals or text", () => {
    expect(parseSettingValue(desc("int"), " 42 ")).toBe(42);
    expect(parseSettingValue(desc("int"), "-3")).toBe(-3);
    expect(parseSettingValue(desc("int"), "1.5")).toBeNull();
    expect(parseSettingValue(desc("int"), "abc")).toBeNull();
    expect(parseSettingValue(desc("int"), "")).toBeNull();
  });

  it("parses reals and rejects empty input", () => {
    expect(parseSettingValue(desc("real"), "1.5")).toBe(1.5);
    expect(parseSettingValue(desc("real"), "")).toBeNull();
    expect(parseSettingValue(desc("real"), "x")).toBeNull();
  });

  it("maps booleans and keeps text as typed", () => {
    expect(parseSettingValue(desc("boolean"), "true")).toBe(true);
    expect(parseSettingValue(desc("boolean"), "0")).toBe(false);
    expect(parseSettingValue(desc("text"), " a b ")).toBe(" a b ");
  });
});
