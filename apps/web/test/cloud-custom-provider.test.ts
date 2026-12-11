import net from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  db: { findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
  connect: vi.fn(),
  execute: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({ cloudServers: m.db }),
}));
vi.mock("@/lib/cloud/machine-ssh", () => ({ connectToMachine: m.connect }));
vi.mock("@/lib/ssh", () => ({ executeSSHScript: m.execute }));

import { createCustomProvider } from "@/lib/cloud/custom";

const row = (externalId: string, extra: Record<string, unknown> = {}) => ({
  externalId,
  host: "127.0.0.1",
  sshPort: 22,
  tags: { good: "yes", ignored: 42 },
  createdAt: new Date("2026-01-01T00:00:00Z"),
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  m.db.findMany.mockResolvedValue([]);
  m.db.findFirst.mockResolvedValue(null);
  m.db.updateMany.mockResolvedValue({ count: 1 });
  m.connect.mockResolvedValue({ end: vi.fn() });
  m.execute.mockResolvedValue({ stdout: "", stderr: "" });
});

afterEach(() => vi.restoreAllMocks());

describe("own VPS provider", () => {
  it("advertises the supported capabilities", () => {
    expect(createCustomProvider("project").capabilities).toMatchObject({
      create: false,
      power: false,
      metrics: false,
      provisioning: "ssh",
    });
  });

  it("maps rows and scopes the list query to active custom machines in the project", async () => {
    const listener = net.createServer();
    await new Promise<void>((resolve) =>
      listener.listen(0, "127.0.0.1", resolve),
    );
    const port = (listener.address() as net.AddressInfo).port;
    m.db.findMany.mockResolvedValue([
      row("reachable", { host: "127.0.0.1", sshPort: port }),
      row("missing-host", { host: null }),
    ]);
    const result = await createCustomProvider("project-a").listServers();
    expect(result).toMatchObject([
      {
        id: "reachable",
        name: "reachable",
        ipv4: "127.0.0.1",
        status: "running",
        tags: { good: "yes" },
      },
      {
        id: "missing-host",
        name: "missing-host",
        ipv4: null,
        status: "unknown",
      },
    ]);
    expect(m.db.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId: "project-a", provider: "custom", deletedAt: null },
      }),
    );
    await new Promise<void>((resolve, reject) =>
      listener.close((error) => (error ? reject(error) : resolve())),
    );
  });

  it("returns null for a missing server and scopes lookups", async () => {
    expect(await createCustomProvider("p").getServer("gone")).toBeNull();
    expect(m.db.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          projectId: "p",
          externalId: "gone",
          provider: "custom",
          deletedAt: null,
        },
      }),
    );
  });

  it("rejects unsupported machine operations with the capability code", async () => {
    const provider = createCustomProvider("p");
    const operations: (() => Promise<unknown>)[] = [
      () => provider.createServer({} as never),
      () => provider.powerOn("id"),
      () => provider.powerOff("id"),
      () => provider.reset("id"),
      () => provider.getMetrics("id", new Date(), new Date()),
    ];
    for (const operation of operations)
      await expect(Promise.resolve().then(operation)).rejects.toMatchObject({
        name: "CloudCapabilityUnsupported",
      });
  });

  it("updates tags on the scoped row and reports missing records", async () => {
    const provider = createCustomProvider("p");
    await provider.setTags("id", { type: "dedi" });
    expect(m.db.updateMany).toHaveBeenCalledWith({
      where: {
        projectId: "p",
        externalId: "id",
        provider: "custom",
        deletedAt: null,
      },
      data: { tags: { type: "dedi" } },
    });
    m.db.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(provider.setTags("gone", {})).rejects.toMatchObject({
      name: "CloudServerNotFound",
    });
  });

  it("reboots through a detached systemctl command and always ends the connection", async () => {
    const end = vi.fn();
    m.db.findFirst.mockResolvedValue(row("id"));
    m.connect.mockResolvedValue({ end });
    await createCustomProvider("p").reboot("id");
    expect(m.execute).toHaveBeenCalledWith(
      { end },
      "nohup sh -c 'sleep 2; systemctl reboot' >/dev/null 2>&1 &",
    );
    expect(end).toHaveBeenCalledOnce();
  });
});
