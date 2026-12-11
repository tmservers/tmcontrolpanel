import { describe, expect, it } from "vitest";
import { listCommands } from "../../src/core/chat/command-catalog";
import { STAFF_COMMANDS } from "../../src/core/chat/staff-commands";

const make = (role: "Admin" | "Moderator" | null) =>
  listCommands({
    native: { help: "help" },
    plugins: [],
    pluginName: (id) => ({ a: "Alpha", b: "Beta" })[id] ?? id,
    role,
  });

describe("command catalog", () => {
  it("hides staff commands from viewers without a role", () => {
    expect(make(null).some((entry) => entry.kind === "staff")).toBe(false);
  });

  it("shows only Moderator commands to moderators and all commands to admins", () => {
    expect(
      make("Moderator")
        .filter((entry) => entry.kind === "staff")
        .every((entry) => entry.source === "Moderator"),
    ).toBe(true);
    expect(
      make("Admin").filter((entry) => entry.kind === "staff"),
    ).toHaveLength(Object.keys(STAFF_COMMANDS).length);
  });

  it("uses plugin names, deduplicates entries, and sorts by plugin then command", () => {
    const entries = listCommands({
      native: {},
      plugins: [
        { name: "zeta", owner: "b" },
        { name: "alpha", owner: "a" },
        { name: "alpha", owner: "a" },
        { name: "beta", owner: "a" },
      ],
      pluginName: (id) => ({ a: "Alpha", b: "Beta" })[id] ?? id,
      role: null,
    });
    expect(entries.map(({ usage, source }) => [usage, source])).toEqual([
      ["/alpha", "Alpha"],
      ["/beta", "Alpha"],
      ["/zeta", "Beta"],
    ]);
  });
});
