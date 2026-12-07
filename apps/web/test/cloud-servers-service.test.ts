import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  session: { user: { id: "admin" } },
  permissions: new Set<string>(),
  provider: {} as Record<string, ReturnType<typeof vi.fn>> & { kind: string },
  redis: { get: vi.fn(), set: vi.fn() },
  rows: { findUnique: vi.fn(), deleteMany: vi.fn() },
  audit: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/utils", () => ({
  hasPermissionSync: (_s: unknown, roles: string[], project: string) =>
    roles.some((r) => m.permissions.has(r.replace(":id:", `:${project}:`))),
  getErrorMessage: (e: unknown) => String(e),
}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    _r: string[],
    cb: (s: unknown) => Promise<unknown>,
  ) => {
    try {
      return { data: await cb(m.session) };
    } catch (e) {
      return { error: (e as Error).message, code: (e as Error).name };
    }
  },
}));
vi.mock("@/lib/cloud/registry", () => ({
  getCloudProvider: async () => m.provider,
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    cloudServers: m.rows,
    hetznerProjects: { findUnique: vi.fn() },
  }),
}));
vi.mock("@/lib/redis", () => ({
  getRedisClient: async () => m.redis,
  getKeyCloudLocations: (id: string) => `loc:${id}`,
  getKeyCloudServerTypes: (id: string) => `type:${id}`,
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  logAudit: m.audit,
}));

import { cloudServerPower, deleteCloudServer } from "@/actions/cloud/servers";
import {
  getCloudServerMetrics,
  getCloudServers,
  getCloudServerTypes,
} from "@/services/cloud/servers";

beforeEach(() => {
  vi.clearAllMocks();
  const cache = new Map<string, string>();
  m.redis.get.mockImplementation(async (key: string) => cache.get(key) ?? null);
  m.redis.set.mockImplementation(async (key: string, value: string) => {
    cache.set(key, value);
    return "OK";
  });
  m.permissions = new Set([
    "hetzner:p1:admin",
    "hetzner:servers:manage",
    "hetzner:servers:create",
    "hetzner:servers:delete",
  ]);
  m.provider = {
    kind: "lightsail",
    listServers: vi.fn().mockResolvedValue([
      {
        id: "s1",
        name: "s",
        status: "running",
        tags: { Password: "secret", safe: "ok" },
      },
    ]),
    getServer: vi.fn().mockResolvedValue({ id: "s1" }),
    powerOn: vi.fn(),
    powerOff: vi.fn(),
    reboot: vi.fn(),
    deleteServer: vi.fn(),
    listServerTypes: vi.fn().mockResolvedValue([{ id: "t1" }]),
  } as unknown as typeof m.provider;
  m.rows.findUnique.mockResolvedValue({
    keyPairName: "key",
    staticIpName: "ip",
  });
  m.rows.deleteMany.mockResolvedValue({ count: 1 });
});

describe("cloud server reads", () => {
  it("strips password tags for viewers and keeps them for project staff", async () => {
    m.permissions = new Set(["hetzner:servers:view"]);
    expect((await getCloudServers("p1")).data?.[0].tags).toEqual({
      safe: "ok",
    });
    m.permissions = new Set(["hetzner:p1:admin"]);
    expect((await getCloudServers("p1")).data?.[0].tags.Password).toBe(
      "secret",
    );
    m.permissions = new Set(["hetzner:p2:admin"]);
    expect(
      (await getCloudServers("p1")).data?.[0].tags.Password,
    ).toBeUndefined();
  });
  it.each(["../x", "a b"])("rejects invalid server id %s", async (id) => {
    await expect(
      getCloudServerMetrics("p1", id, new Date(0), new Date()),
    ).rejects.toThrow(/Invalid server id/);
  });
  it("rejects metrics ranges whose start is not before end", async () => {
    const date = new Date();
    expect((await getCloudServerMetrics("p1", "s1", date, date)).error).toMatch(
      /before/,
    );
  });
  it("caches server types in Redis", async () => {
    await getCloudServerTypes("p1");
    await getCloudServerTypes("p1");
    expect(m.provider.listServerTypes).toHaveBeenCalledOnce();
  });
});

describe("cloud server actions", () => {
  it("dispatches power actions, rejects unknown actions and missing servers, and audits failures", async () => {
    await cloudServerPower("p1", "s1", "on");
    expect(m.provider.powerOn).toHaveBeenCalledWith("s1");
    expect(
      (await cloudServerPower("p1", "s1", "wat" as never)).error,
    ).toBeTruthy();
    m.provider.getServer.mockResolvedValueOnce(null);
    expect((await cloudServerPower("p1", "s1", "off")).error).toBeTruthy();
    m.provider.powerOff.mockRejectedValueOnce(new Error("failed"));
    await cloudServerPower("p1", "s1", "off");
    expect(m.audit).toHaveBeenCalled();
  });
  it("passes provider resources to delete and scopes hard deletion by project", async () => {
    await deleteCloudServer("p1", "s1");
    expect(m.provider.deleteServer).toHaveBeenCalledWith("s1", {
      keyPairName: "key",
      staticIpName: "ip",
    });
    expect(m.rows.deleteMany).toHaveBeenCalledWith({
      where: { projectId: "p1", externalId: "s1" },
    });
  });
  it("does not delete if provider cannot find the server", async () => {
    m.provider.getServer.mockResolvedValueOnce(null);
    expect((await deleteCloudServer("p1", "s1")).error).toBeTruthy();
    expect(m.rows.deleteMany).not.toHaveBeenCalled();
  });
});
