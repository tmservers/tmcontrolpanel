import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findServer: vi.fn(),
  findProject: vi.fn(),
  findCloudServer: vi.fn(),
  redisSet: vi.fn(),
  restartCloudStack: vi.fn(),
  rebootCloudMachine: vi.fn(),
  resetHetznerServer: vi.fn(),
  restartTrackmaniaStack: vi.fn(),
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
  resetHetznerServer: mocks.resetHetznerServer,
  restartTrackmaniaStack: mocks.restartTrackmaniaStack,
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    servers: { findFirst: mocks.findServer },
    cloudProjects: { findFirst: mocks.findProject },
    cloudServers: { findFirst: mocks.findCloudServer },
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
  cloudServerId: "42",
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
  mocks.findCloudServer.mockResolvedValue({ stoppedOnPurposeAt: null });
  mocks.redisSet.mockResolvedValue("OK");
});

it("restarts cloud stack zero", async () => {
  const response = await POST(request("restart"));
  expect(response.status).toBe(200);
  expect(mocks.restartCloudStack).toHaveBeenCalledWith("project-a", "42", 0);
});

it("reboots a cloud machine for powercycle", async () => {
  mocks.findServer.mockResolvedValue({
    id: "server-a",
    watchdog: { ...settings, action: "powercycle" },
  });
  const response = await POST(request("powercycle"));
  expect(response.status).toBe(200);
  expect(mocks.rebootCloudMachine).toHaveBeenCalledWith("project-a", "42");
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

it("restarts a Hetzner stack using the numeric cloud target", async () => {
  mocks.findProject.mockResolvedValue({ id: "project-a", provider: "hetzner" });
  const response = await POST(request("restart"));
  expect(response.status).toBe(200);
  expect(mocks.restartTrackmaniaStack).toHaveBeenCalledWith("project-a", 42, 0);
  expect(mocks.logAudit).toHaveBeenCalledWith(
    null,
    "server-a",
    "server.watchdog.recover",
    expect.objectContaining({ cloudServerId: "42" }),
  );
});

it("returns 409 for a non-numeric Hetzner target", async () => {
  mocks.findProject.mockResolvedValue({ id: "project-a", provider: "hetzner" });
  mocks.findServer.mockResolvedValue({
    id: "server-a",
    watchdog: { ...settings, cloudServerId: "machine-a" },
  });
  const response = await POST(request("restart"));
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({
    error: "No machine is linked",
  });
  expect(mocks.restartTrackmaniaStack).not.toHaveBeenCalled();
});

it("does not recover a non-Hetzner machine stopped on purpose", async () => {
  mocks.findCloudServer.mockResolvedValue({ stoppedOnPurposeAt: new Date() });
  const response = await POST(request("restart"));
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({
    error: "The machine was stopped on purpose",
  });
  expect(mocks.restartCloudStack).not.toHaveBeenCalled();
  expect(mocks.rebootCloudMachine).not.toHaveBeenCalled();
});
