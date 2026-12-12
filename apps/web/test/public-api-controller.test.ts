import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  authenticate: vi.fn(),
  link: null as null | Record<string, string>,
  run: vi.fn(),
  audit: vi.fn(),
  clearUi: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/ratelimiter", () => ({
  takeRateLimitToken: async () => ({ allowed: true, retryAfterMs: 0 }),
}));
vi.mock("@/lib/api-keys/authenticate", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  authenticateApiKey: m.authenticate,
}));
vi.mock("@/lib/gbx-service", () => ({
  gbxService: { clearControllerUi: m.clearUi },
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: m.audit,
}));
// The SSH layer is mocked; the script builders and parsers are the real ones
vi.mock("@/actions/cloud/server-only/controllers", () => ({
  controllerPermissions: (id: string) => [
    `servers:${id}:admin`,
    `group:servers:${id}:admin`,
  ],
  requireControllerLink: async () => {
    if (!m.link) throw new ServerError("Not linked", "NotFound");
    return m.link;
  },
  withMachine: async (
    _p: string,
    _m: string,
    run: (conn: object) => Promise<unknown>,
  ) => run({}),
  runControllerScript: m.run,
}));

import * as logsRoute from "@/app/api/v1/servers/[serverId]/controller/logs/route";
import * as restartRoute from "@/app/api/v1/servers/[serverId]/controller/restart/route";
import * as controllerRoute from "@/app/api/v1/servers/[serverId]/controller/route";
import * as startRoute from "@/app/api/v1/servers/[serverId]/controller/start/route";
import * as stopRoute from "@/app/api/v1/servers/[serverId]/controller/stop/route";
import * as updateRoute from "@/app/api/v1/servers/[serverId]/controller/update/route";
import { ServerError } from "@/types/responses";
import { sessionClaimsSchema } from "@tmcontrolpanel/shared";
import {
  CONTROLLER_LOG_MAX_CHARS,
  CONTROLLER_LOG_MAX_LINES,
} from "@tmcontrolpanel/shared/public-api";
import { onA, principal, req } from "./helpers/public-api";

const claims = (permissions: string[], admin = false) =>
  sessionClaimsSchema.parse({
    id: "user-1",
    login: "creator",
    displayName: "Creator",
    admin,
    permissions,
  });
const actorWith = (permissions: string[], admin = false) => ({
  userId: "user-1",
  login: "creator",
  displayName: "Creator",
  apiKeyId: "key-1",
  claims: claims(permissions, admin),
});
const asAdmin = (scopes?: Parameters<typeof principal>[0]) => ({
  ...principal(scopes),
  actor: actorWith(["servers:server-a:admin"]),
});

const SECRET = "hunter2-secret";
const inspect = JSON.stringify([
  {
    Config: {
      Image: "pyplanet:latest",
      Env: [`DB_PASSWORD=${SECRET}`, "PY_ADMINS=me"],
      Labels: {},
    },
    State: {
      Status: "running",
      Running: true,
      Restarting: false,
      ExitCode: 0,
      StartedAt: "2026-01-01T00:00:00Z",
      FinishedAt: "0001-01-01T00:00:00Z",
    },
    RestartCount: 2,
    HostConfig: {},
    Mounts: [{ Destination: "/app/server" }],
  },
]);
const status = (compose = 1) => `@@now
1800000000
@@inspect
${inspect}
@@compose
${compose}
@@envkeys
PY_ADMINS
@@managed
1
@@version
0.9.1
`;
const logs = (text: string) => `@@inspect\n${inspect}\n@@logs\n${text}`;
const send = (method: string, path: string) =>
  req(`/servers/server-a/controller${path}`, { method });
const scriptsRun = () => m.run.mock.calls.map((c) => c[1] as string);

beforeEach(() => {
  vi.clearAllMocks();
  m.link = {
    type: "pyplanet",
    projectId: "p",
    cloudServerId: "m",
    container: "stack-1-pyplanet-1",
  };
  m.authenticate.mockResolvedValue(asAdmin());
  m.run.mockResolvedValue(status());
});

describe("v1 controller reads", () => {
  it("returns type, version and state without machine details", async () => {
    const res = await controllerRoute.GET(send("GET", ""), onA());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      data: {
        type: "pyplanet",
        state: "running",
        version: "0.9.1",
        image: "pyplanet:latest",
        startedAt: "2026-01-01T00:00:00Z",
        finishedAt: null,
        exitCode: 0,
        restarts: 2,
        canUpdate: true,
      },
    });
    expect(JSON.stringify(body)).not.toContain("stack-1");
  });

  it("answers 404 when no controller is linked", async () => {
    m.link = null;
    const res = await controllerRoute.GET(send("GET", ""), onA());
    expect(res.status).toBe(404);
    expect(m.run).not.toHaveBeenCalled();
  });

  it("masks the container's secrets in the logs", async () => {
    m.run.mockResolvedValue(logs(`login with ${SECRET} ok\nsecond line\n`));
    const res = await logsRoute.GET(send("GET", "/logs?lines=50"), onA());
    const body = await res.json();
    expect(body.data.log).toContain("login with ***** ok");
    expect(JSON.stringify(body)).not.toContain(SECRET);
    expect(body.data).toMatchObject({ lines: 2, truncated: false });
    expect(scriptsRun()[0]).toContain("--tail 50");
  });

  it("rejects more lines than the cap before reaching the machine", async () => {
    const res = await logsRoute.GET(
      send("GET", `/logs?lines=${CONTROLLER_LOG_MAX_LINES + 1}`),
      onA(),
    );
    expect(res.status).toBe(400);
    expect(m.run).not.toHaveBeenCalled();
  });

  it("cuts oversized logs to the newest part, on a line boundary", async () => {
    const line = `${"x".repeat(999)}\n`;
    const text = line.repeat(400) + "last line\n";
    m.run.mockResolvedValue(logs(text));
    const res = await logsRoute.GET(send("GET", "/logs?lines=1000"), onA());
    const { data } = await res.json();
    expect(data.truncated).toBe(true);
    expect(data.log.length).toBeLessThanOrEqual(CONTROLLER_LOG_MAX_CHARS);
    expect(data.log.endsWith("last line")).toBe(true);
    expect(data.log.startsWith("x")).toBe(true);
    expect(data.log.split("\n")[0]).toHaveLength(999);
  });
});

describe("v1 controller writes", () => {
  it.each([
    ["start", startRoute, false],
    ["stop", stopRoute, true],
    ["restart", restartRoute, true],
  ] as const)(
    "%s runs the power script and is audited",
    async (action, route, clears) => {
      m.run.mockResolvedValue("");
      const res = await route.POST(send("POST", `/${action}`), onA());
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ data: { action } });
      expect(scriptsRun()).toHaveLength(1);
      expect(m.audit).toHaveBeenCalledWith(
        "user-1",
        "server-a",
        `server.controller.${action}`,
      );
      expect(m.clearUi).toHaveBeenCalledTimes(clears ? 1 : 0);
    },
  );

  it("audits a failed command with the redacted error", async () => {
    m.run.mockRejectedValue(
      new ServerError("Docker: no such container", "ControllerCommandFailed"),
    );
    const res = await stopRoute.POST(send("POST", "/stop"), onA());
    expect(res.status).toBe(502);
    expect(m.audit).toHaveBeenCalledWith(
      "user-1",
      "server-a",
      "server.controller.stop",
      undefined,
      "Docker: no such container",
    );
  });

  it("updates and reports the versions before and after", async () => {
    m.run
      .mockResolvedValueOnce(status())
      .mockResolvedValueOnce("@@from\n0.9.1\n@@log\npulled\n@@to\n1.0.0\n");
    const res = await updateRoute.POST(send("POST", "/update"), onA());
    expect(await res.json()).toEqual({ data: { from: "0.9.1", to: "1.0.0" } });
    expect(m.audit).toHaveBeenCalledWith(
      "user-1",
      "server-a",
      "server.controller.update",
    );
  });

  it("refuses to update an installation the panel can't update", async () => {
    m.run.mockResolvedValue(status(0));
    const res = await updateRoute.POST(send("POST", "/update"), onA());
    expect(res.status).toBe(409);
    expect(m.run).toHaveBeenCalledTimes(1);
    expect(m.audit).toHaveBeenCalledWith(
      "user-1",
      "server-a",
      "server.controller.update",
      undefined,
      expect.any(String),
    );
  });
});

describe("v1 controller access", () => {
  it.each([
    ["server admin", ["servers:server-a:admin"], false, 200],
    ["group admin", ["group:servers:server-a:admin"], false, 200],
    ["panel admin", [], true, 200],
    ["server moderator", ["servers:server-a:moderator"], false, 403],
    ["admin of another server", ["servers:server-b:admin"], false, 403],
  ])("%s: %i", async (_, permissions, admin, expected) => {
    m.authenticate.mockResolvedValue({
      ...principal(),
      actor: actorWith(permissions, admin),
    });
    const res = await controllerRoute.GET(send("GET", ""), onA());
    expect(res.status).toBe(expected);
    if (expected === 403) expect(m.run).not.toHaveBeenCalled();
  });

  it("denies a write without touching the machine or the audit log", async () => {
    m.authenticate.mockResolvedValue({
      ...principal(),
      actor: actorWith(["servers:server-a:moderator"]),
    });
    const res = await restartRoute.POST(send("POST", "/restart"), onA());
    expect(res.status).toBe(403);
    expect(m.run).not.toHaveBeenCalled();
    expect(m.audit).not.toHaveBeenCalled();
  });

  it("denies a server the key can't reach", async () => {
    const res = await controllerRoute.GET(
      send("GET", ""),
      onA({ serverId: "server-c" }),
    );
    expect(res.status).toBe(403);
    expect(m.run).not.toHaveBeenCalled();
  });

  it("needs controllers:read to read and controllers:write to change", async () => {
    m.authenticate.mockResolvedValue(asAdmin(["controllers:read"]));
    expect((await controllerRoute.GET(send("GET", ""), onA())).status).toBe(
      200,
    );
    expect(
      (await restartRoute.POST(send("POST", "/restart"), onA())).status,
    ).toBe(403);
    expect(
      (await updateRoute.POST(send("POST", "/update"), onA())).status,
    ).toBe(403);

    m.authenticate.mockResolvedValue(asAdmin(["controllers:write"]));
    expect((await controllerRoute.GET(send("GET", ""), onA())).status).toBe(
      403,
    );
    expect((await logsRoute.GET(send("GET", "/logs"), onA())).status).toBe(403);
    expect(m.run).toHaveBeenCalledTimes(1);
  });
});
