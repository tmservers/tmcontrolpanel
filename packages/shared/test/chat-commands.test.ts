import { describe, expect, it } from "vitest";
import {
  BUILTIN_COMMANDS,
  isCommandDisabled,
  resolveDisabledCommands,
} from "../src/chat-commands";

describe("resolveDisabledCommands", () => {
  it("is empty without a stored list or controller", () => {
    expect(resolveDisabledCommands(null)).toEqual([]);
    expect(resolveDisabledCommands(null, null)).toEqual([]);
  });

  it("follows the linked controller when nothing is stored", () => {
    const disabled = resolveDisabledCommands(null, "pyplanet");
    expect(disabled).toContain("//pause");
    expect(disabled).not.toContain("//spec");
  });

  it("ignores unknown controller types", () => {
    expect(resolveDisabledCommands(null, "nope")).toEqual([]);
    expect(resolveDisabledCommands(null, "toString")).toEqual([]);
  });

  it("lets an explicit list beat the controller", () => {
    expect(resolveDisabledCommands([], "pyplanet")).toEqual([]);
    expect(resolveDisabledCommands(["//spec"], "pyplanet")).toEqual(["//spec"]);
  });

  it("drops unknown values from a stored list", () => {
    expect(resolveDisabledCommands(["//skip", "/bogus", 5, null])).toEqual([
      "//skip",
    ]);
  });

  it("only offers known commands", () => {
    expect(resolveDisabledCommands(["//skip"], null)).toSatisfy(
      (list: string[]) =>
        list.every((c) => BUILTIN_COMMANDS.includes(c as never)),
    );
  });
});

describe("isCommandDisabled", () => {
  it("matches commands in the list", () => {
    expect(isCommandDisabled(["//skip"], "//skip")).toBe(true);
    expect(isCommandDisabled(["//skip"], "/skip")).toBe(false);
    expect(isCommandDisabled([], "//skip")).toBe(false);
  });

  it("treats /ai as an alias of /co", () => {
    expect(isCommandDisabled(["/co"], "/ai")).toBe(true);
    expect(isCommandDisabled(["/co+"], "/ai+")).toBe(true);
    expect(isCommandDisabled([], "/ai")).toBe(false);
  });
});
