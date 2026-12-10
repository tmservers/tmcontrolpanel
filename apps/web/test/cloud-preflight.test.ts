import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  PREFLIGHT_SCRIPT,
  parseFreeSlots,
  parsePreflight,
  preflightPassed,
} from "../src/lib/cloud/preflight";

const ids = [
  "root",
  "arch",
  "os",
  "systemd",
  "memory",
  "disk",
  "internet",
  "ports",
  "docker",
  "firewall",
];
const allOk = ids.map((id) => `PREFLIGHT|${id}|ok|ready`).join("\n");

describe("cloud preflight parsing", () => {
  it.each([
    ["FREESLOTS|1,2,9", [1, 2, 9]],
    ["noise\nFREESLOTS|0,10,-1,3x,4\n", [0, 3, 4]],
    ["PREFLIGHT|ports|ok|ready", []],
    ["FREESLOTS|", []],
  ])("parses free slots from %s", (output, expected) => {
    expect(parseFreeSlots(output)).toEqual(expected);
  });

  it("parses all expected checks", () => {
    const checks = parsePreflight(allOk);
    expect(checks).toHaveLength(ids.length);
    expect(checks.every((check) => check.status === "ok")).toBe(true);
    expect(checks[0]).toMatchObject({
      id: "root",
      label: "Root access",
      detail: "ready",
    });
  });

  it("treats unknown statuses as failures and preserves unknown IDs", () => {
    expect(parsePreflight("PREFLIGHT|custom|maybe|detail")[0]).toEqual({
      id: "custom",
      label: "custom",
      status: "fail",
      detail: "detail",
    });
  });

  it("ignores noise lines", () => {
    expect(parsePreflight(`noise\n${allOk}\nmore noise`)).toHaveLength(
      ids.length,
    );
  });

  it("reports expected checks missing from output", () => {
    expect(parsePreflight("PREFLIGHT|root|ok|ready")).toContainEqual({
      id: "arch",
      label: "CPU architecture",
      status: "fail",
      detail: "Check did not run",
    });
  });

  it("returns a script failure when there are no preflight lines", () => {
    expect(parsePreflight(" failure output ")).toEqual([
      {
        id: "script",
        label: "Preflight script",
        status: "fail",
        detail: "failure output",
      },
    ]);
    expect(parsePreflight("\n")[0].detail).toBe("No output");
  });

  it("passes only when no check failed", () => {
    expect(preflightPassed(parsePreflight(allOk))).toBe(true);
    expect(preflightPassed(parsePreflight("PREFLIGHT|root|fail|bad"))).toBe(
      false,
    );
  });

  it.skipIf(process.platform !== "linux" || !hasBash())(
    "runs successfully in bash and emits each expected ID exactly once",
    () => {
      const output = execFileSync("bash", ["-s"], {
        input: PREFLIGHT_SCRIPT,
        encoding: "utf8",
      });
      const emittedIds = output
        .split(/\r?\n/)
        .filter((line) => line.startsWith("PREFLIGHT|"))
        .map((line) => line.split("|")[1]);
      expect(emittedIds.sort()).toEqual([...ids].sort());
      expect(output).toMatch(/^FREESLOTS\|/m);
    },
  );
});

function hasBash(): boolean {
  try {
    execFileSync("bash", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
