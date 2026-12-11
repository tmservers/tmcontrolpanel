import {
  failureText,
  parseLogs,
  parsePlugins,
  parseStatus,
  parseTargets,
  settingsFromEnv,
} from "@/lib/controllers/inspect";
import { describe, expect, it } from "vitest";

const inspect = (overrides: Record<string, unknown> = {}) => ({
  Config: {
    Image: "pyplanet/pyplanet:latest",
    Env: [
      "PY_ADMINS=admin",
      "SECRET=top-secret",
      "PASSWORD=p a",
      "DATABASE=mysql://u:dbpass@host/db",
    ],
    Labels: {},
  },
  State: {
    Status: "running",
    Running: true,
    Restarting: false,
    OOMKilled: false,
    ExitCode: 0,
    StartedAt: "2026-01-01T00:00:00Z",
    FinishedAt: "0001-01-01T00:00:00Z",
  },
  RestartCount: 2,
  HostConfig: { RestartPolicy: { Name: "unless-stopped" } },
  Mounts: [{ Destination: "/app/server" }],
  ...overrides,
});
const output = (obj = inspect(), extras = "") =>
  `@@now\n${Date.now() / 1000}\n@@inspect\n${JSON.stringify([obj])}\n@@compose\n1\n@@envkeys\nPY_ADMINS\n@@managed\n1\n${extras}`;

describe("controller inspection parsing", () => {
  it("parses missing, running and crashed status", () => {
    expect(parseStatus("@@missing\n", "pyplanet").state).toBe("missing");
    expect(parseStatus(output(), "pyplanet").state).toBe("running");
    expect(
      parseStatus(
        output(
          inspect({
            State: { ...inspect().State, Running: false, Restarting: true },
          }),
        ),
        "pyplanet",
      ).state,
    ).toBe("crashed");
  });
  it("reports capability differences for Compose and managed stacks", () => {
    expect(parseStatus(output(), "pyplanet").capabilities).toEqual({
      settings: true,
      plugins: true,
      update: true,
      manage: true,
    });
    expect(
      parseStatus(
        output(inspect(), "").replace("@@compose\n1", "@@compose\n0"),
        "pyplanet",
      ).capabilities,
    ).toMatchObject({ settings: false, update: false, manage: false });
  });
  it("never returns the MiniControl secret in settings", () => {
    expect(
      settingsFromEnv("minicontrol", {
        SECRET: "secret",
        IDENTIFIER: "id",
        ADMINS: "a,b",
      }),
    ).toEqual({
      settings: {
        type: "minicontrol",
        admins: ["a", "b"],
        contactInfo: "",
        identifier: "id",
        secret: "",
      },
      hasSecret: true,
    });
  });
  it("strips terminal codes and redacts raw, URL and escaped secrets", () => {
    const text =
      "@@inspect\n" +
      JSON.stringify([inspect()]) +
      "\n@@logs\n\u001b[31m top-secret | p%20a | p a | dbpass | top\\u002dsecret \u001b[0m\n";
    const logs = parseLogs(text);
    expect(logs).not.toContain("\u001b");
    for (const secret of ["top-secret", "p a", "p%20a", "dbpass"])
      expect(logs).not.toContain(secret);
    expect(logs.match(/\*\*\*\*\*/g)?.length).toBeGreaterThanOrEqual(4);
  });
  it("shows only the last section of a failed script, without secrets", () => {
    const env = "@@env\nDB_PASSWORD=hunter2\n";
    expect(failureText(`${env}@@services\ndocker is down\n`, [])).toBe(
      "docker is down",
    );
    expect(failureText(env, [])).toBe("");
    const logs = `@@inspect\n${JSON.stringify([inspect()])}\n@@logs\n`;
    expect(failureText(`${logs}url with dbpass\nno such file`, [])).toBe(
      "url with *****\nno such file",
    );
    expect(failureText("@@inspect\n[{broken\n@@logs\ndbpass", [])).toBe("");
    expect(failureText("login hunter2 failed", ["hunter2"])).toBe(
      "login ***** failed",
    );
  });
  it("parses plugins and stack targets", () => {
    expect(
      parsePlugins(
        '@@result\n[{"id":"pyplanet.apps.contrib.local_records","enabled":true,"requires":[]},{"id":"pyplanet.apps.contrib.karma","enabled":false,"requires":["pyplanet.apps.contrib.local_records"]}]',
        "pyplanet",
      ),
    ).toEqual([
      {
        id: "pyplanet.apps.contrib.karma",
        name: "karma",
        enabled: false,
        requires: ["pyplanet.apps.contrib.local_records"],
      },
      {
        id: "pyplanet.apps.contrib.local_records",
        name: "local_records",
        enabled: true,
      },
    ]);
    expect(
      parseTargets(
        "@@stacks\nstack-2\n@@containers\nstack-2-dedicated-1|trackmania/server:latest|running|stack-2|dedicated|0.0.0.0:5002->5000/tcp\nstack-2-minicontrol-1|minicontrol/server:latest|running|stack-2|minicontrol|\n",
      ),
    ).toMatchObject([
      {
        stack: "stack-2",
        serverNumber: 2,
        xmlrpcPort: 5002,
        controller: { type: "minicontrol" },
      },
    ]);
  });
});
