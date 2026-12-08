import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findServer: vi.fn(),
  findProject: vi.fn(),
  redisSet: vi.fn(),
  restartCloudStack: vi.fn(),
  rebootCloudMachine: vi.fn(),
  logAudit: vi.fn(),
}));

vi.mock("@/actions/cloud/server-only/recovery", () => ({
  restartCloudStack: mocks.restartCloudStack,
  rebootCloudMachine: mocks.rebootCloudMachine,
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: mocks.logAudit,
}));
vi.mock("@/actions/hetzner/server-only/recovery", () => ({
  resetHetznerServer: vi.fn(),
  restartTrackmaniaStack: vi.fn(),
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    servers: { findFirst: mocks.findServer },
    cloudProjects: { findFirst: mocks.findProject },
  }),
}));
vi.mock("@/lib/internal-auth", () => ({
  internalTokenConfigured: () => true,
  validInternalToken: () => true,
}));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));
vi.mock("@/lib/redis", () => ({
  getRedisClient: async () => ({ set: mocks.redisSet }),
}));

import { POST } from "@/app/api/internal/watchdog/route";

const settings = {
  enabled: true,
  action: "restart",
  hetznerProjectId: "project-a",
  hetznerServerId: null,
  cloudServerId: "machine-a",
  tmServerNumber: 0,
};

function request(action: "restart" | "powercycle") {
  return new Request("http://localhost/api/internal/watchdog", {
    method: "POST",
    headers: {
      authorization: "Bearer token",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      serverId: "server-a",
      action,
      reason: "ping",
      attempt: 1,
    }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findServer.mockResolvedValue({ id: "server-a", watchdog: settings });
  mocks.findProject.mockResolvedValue({
    id: "project-a",
    provider: "lightsail",
  });
  mocks.redisSet.mockResolvedValue("OK");
});

it("restarts cloud stack zero", async () => {
  const response = await POST(request("restart"));
  expect(response.status).toBe(200);
  expect(mocks.restartCloudStack).toHaveBeenCalledWith(
    "project-a",
    "machine-a",
    0,
  );
});

it("reboots a cloud machine for powercycle", async () => {
  mocks.findServer.mockResolvedValue({
    id: "server-a",
    watchdog: { ...settings, action: "powercycle" },
  });
  const response = await POST(request("powercycle"));
  expect(response.status).toBe(200);
  expect(mocks.rebootCloudMachine).toHaveBeenCalledWith(
    "project-a",
    "machine-a",
  );
});

it("returns 409 when a cloud machine is not linked", async () => {
  mocks.findServer.mockResolvedValue({
    id: "server-a",
    watchdog: { ...settings, cloudServerId: null },
  });
  const response = await POST(request("restart"));
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({
    error: "No machine is linked",
  });
  expect(mocks.restartCloudStack).not.toHaveBeenCalled();
});
