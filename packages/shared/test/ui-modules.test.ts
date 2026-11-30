import { describe, expect, it } from "vitest";
import {
  isApiVersionAtLeast,
  mergeUiModuleOverrides,
  parseUiModules,
  toResetPropertiesPayload,
  toSetPropertiesPayload,
  uiModuleOverrideSchema,
} from "../src/ui-modules";

describe("UI module helpers", () => {
  it("flags only provided SetProperties fields", () => {
    expect(
      JSON.parse(
        toSetPropertiesPayload([{ id: "a", visible: false }, { id: "b" }]),
      ),
    ).toEqual({
      uimodules: [
        { id: "a", visible: false, visible_update: true },
        { id: "b" },
      ],
    });
  });

  it("builds reset payloads", () => {
    expect(JSON.parse(toResetPropertiesPayload(["a", "b"]))).toEqual({
      uimodules: ["a", "b"],
    });
  });

  it("merges by id while retaining first appearance order", () => {
    expect(
      mergeUiModuleOverrides(
        [{ id: "a", scale: 1 }, { id: "b" }],
        [{ id: "a", visible: false }, { id: "c" }],
      ),
    ).toEqual([{ id: "a", visible: false }, { id: "b" }, { id: "c" }]);
  });

  it("compares API versions and tolerates malformed versions", () => {
    expect(isApiVersionAtLeast("3.2.0", "3.2.0")).toBe(true);
    expect(isApiVersionAtLeast("3.1.9", "3.2.0")).toBe(false);
    expect(isApiVersionAtLeast("3.10.0", "3.2.0")).toBe(true);
    expect(isApiVersionAtLeast("3.2.0-beta.1+build", "3.2.0")).toBe(true);
    expect(() => isApiVersionAtLeast("2023-04-24", "3.2.0")).not.toThrow();
  });

  it("parses modules with defaults and drops malformed entries", () => {
    expect(
      parseUiModules([
        null,
        4,
        {},
        { id: 2 },
        { id: "a" },
        { id: "b", position: [4, 5], scale: 2, visible: false },
      ]),
    ).toEqual([
      { id: "a", position: [0, 0], scale: 1, visible: true },
      { id: "b", position: [4, 5], scale: 2, visible: false },
    ]);
    expect(parseUiModules(null)).toEqual([]);
  });

  it("validates override IDs and positions", () => {
    expect(
      uiModuleOverrideSchema.safeParse({ id: "a", position: [161, 0] }).success,
    ).toBe(false);
    expect(
      uiModuleOverrideSchema.safeParse({ id: "a", position: [0, 91] }).success,
    ).toBe(false);
    expect(uiModuleOverrideSchema.safeParse({ id: "bad id" }).success).toBe(
      false,
    );
    expect(uiModuleOverrideSchema.safeParse({ id: "only-id" }).success).toBe(
      true,
    );
  });
});
