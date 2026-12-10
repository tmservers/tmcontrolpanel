import { CONTROLLER_TYPES } from "@/lib/controllers/definitions";
import {
  TARGETS_SCRIPT,
  envLine,
  envScript,
  evoscReadSettingsScript,
  evoscWriteSettingsScript,
  logsScript,
  maniacontrolWriteAdminsScript,
  powerScript,
  pyplanetLiveAdminsScript,
  pyplanetReadAdminsScript,
  pyplanetWriteAdminsScript,
  readPluginsScript,
  shellWord,
  stackFactsScript,
  statusScript,
  updateScript,
  writePluginsScript,
} from "@/lib/controllers/scripts";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const HOSTILE = [
  "'",
  '"',
  "$HOME",
  "`id`",
  "tail\\",
  "two  words",
  "# comment",
  "$(id)",
  "TMCP_ENV_EOF",
];

const bash = (args: string[], input?: string) =>
  spawnSync("bash", args, { input, encoding: "utf8" });

describe("controller shell quoting", () => {
  it.each(HOSTILE)("passes %j to bash unchanged", (value) => {
    expect(bash(["-c", `printf '%s' ${shellWord(value)}`]).stdout).toBe(value);
  });

  // Docker Compose reads the env file, not bash; backticks have no meaning there
  it("escapes what Compose expands in double quotes", () => {
    expect(envLine("KEY", 'a\\b "c" $d `e` #f')).toBe(
      'KEY="a\\\\b \\"c\\" \\$d `e` #f"',
    );
  });

  it.each(["a\nB=1", "a\rb", "a\0b"])("refuses line breaks", (value) => {
    expect(() => envLine("KEY", value)).toThrow();
  });

  it("refuses keys that aren't plain variable names", () => {
    expect(() => envLine("A=1\nB", "x")).toThrow();
  });
});

describe("controller scripts", () => {
  const container = "it's";
  const perType = CONTROLLER_TYPES.flatMap((type): [string, string][] => [
    [`${type} status`, statusScript(container, type)],
    [`${type} update`, updateScript(container, type)],
    [`${type} plugins`, readPluginsScript(container, type)],
    [
      `${type} env`,
      envScript(
        container,
        type,
        Object.fromEntries(HOSTILE.map((value, i) => [`KEY_${i}`, value])),
      ),
    ],
    ...(type === "minicontrol"
      ? []
      : [
          [
            `${type} plugin changes`,
            writePluginsScript(container, type, ["a'b"]),
          ] as [string, string],
        ]),
  ]);

  it.each([
    ...perType,
    ["targets", TARGETS_SCRIPT],
    ["stack facts", stackFactsScript(1)],
    ["logs", logsScript(container, 10)],
    ["stop", powerScript(container, "evosc", "stop")],
    ["start", powerScript(container, "pyplanet", "start")],
    ["PyPlanet restart", powerScript(container, "pyplanet", "restart")],
    ["PyPlanet admins", pyplanetReadAdminsScript(container)],
    [
      "PyPlanet live admin changes",
      pyplanetLiveAdminsScript(container, [{ login: "a", level: 1 }]),
    ],
    [
      "PyPlanet admin changes",
      pyplanetWriteAdminsScript(container, [{ login: "a", level: 1 }], null),
    ],
    [
      "PyPlanet owner changes",
      pyplanetWriteAdminsScript(container, [{ login: "a", level: 3 }], ["a"]),
    ],
    ["ManiaControl admins", maniacontrolWriteAdminsScript(container, ["a"])],
    ["EvoSC settings", evoscReadSettingsScript(container)],
    [
      "EvoSC settings changes",
      evoscWriteSettingsScript(container, {
        admins: ["a"],
        mapCooldown: 1,
        afkTimeout: 1,
        announceJoins: true,
        announceLeaves: false,
      }),
    ],
  ])("%s is valid bash", (_, script) => {
    const result = bash(["-n"], script);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });
});
