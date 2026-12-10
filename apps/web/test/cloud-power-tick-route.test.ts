import { POST } from "@/app/api/internal/cloud-power/tick/route";
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  configured: vi.fn(),
  valid: vi.fn(),
  set: vi.fn(),
  run: vi.fn(),
  warn: vi.fn(),
  events: vi.fn(),
}));
vi.mock("@/actions/cloud/server-only/match-events", () => ({
  runMatchEventTick: m.events,
}));
vi.mock("@/actions/cloud/server-only/power", () => ({ runPowerTick: m.run }));
vi.mock("@/lib/internal-auth", () => ({
  internalTokenConfigured: m.configured,
  validInternalToken: m.valid,
}));
vi.mock("@/lib/redis", () => ({
  getRedisClient: async () => ({ set: m.set }),
}));
vi.mock("@/lib/logger", () => ({ logger: { warn: m.warn } }));
const request = () =>
  new Request("http://localhost/api/internal/cloud-power/tick", {
    method: "POST",
    headers: { authorization: "Bearer token" },
  });
beforeEach(() => {
  vi.clearAllMocks();
  m.configured.mockReturnValue(true);
  m.valid.mockReturnValue(true);
  m.set.mockResolvedValue("OK");
  m.run.mockResolvedValue(2);
  m.events.mockResolvedValue(undefined);
});
it("rejects missing token configuration and invalid credentials", async () => {
  m.configured.mockReturnValue(false);
  expect((await POST(request())).status).toBe(404);
  m.configured.mockReturnValue(true);
  m.valid.mockReturnValue(false);
  expect((await POST(request())).status).toBe(401);
  expect(m.set).not.toHaveBeenCalled();
});
it("skips a locked tick and returns action count when acquired", async () => {
  m.set.mockResolvedValueOnce(null);
  expect(await (await POST(request())).json()).toEqual({
    ok: true,
    skipped: true,
  });
  expect(m.run).not.toHaveBeenCalled();
  expect(await (await POST(request())).json()).toEqual({
    ok: true,
    actions: 2,
  });
  expect(m.set).toHaveBeenCalledWith("cloud-power:tick", "1", "EX", 55, "NX");
});
it("reports runner failures", async () => {
  m.run.mockRejectedValue(new Error("runner failed"));
  const response = await POST(request());
  expect(response.status).toBe(500);
  expect(await response.json()).toMatchObject({
    ok: false,
    error: "Runner failed",
  });
  expect(m.warn).toHaveBeenCalled();
});

it("starts match events without waiting for them and survives their failure", async () => {
  m.events.mockReturnValueOnce(new Promise(() => undefined));
  expect((await POST(request())).status).toBe(200);
  m.events.mockRejectedValueOnce(new Error("down"));
  expect((await POST(request())).status).toBe(200);
  expect(m.events).toHaveBeenCalledTimes(2);
});
