import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  warn: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/axios/hetzner", () => ({
  axiosHetzner: {
    get: mocks.get,
    post: mocks.post,
    put: mocks.put,
    delete: mocks.delete,
  },
}));
vi.mock("@/lib/logger", () => ({ logger: { warn: mocks.warn } }));

import { createHetznerProvider } from "@/lib/cloud/hetzner";

const server = (status = "running") => ({
  id: 12,
  name: "node",
  status,
  created: "2026-01-01T00:00:00Z",
  public_net: { ipv4: { ip: "192.0.2.1" } },
  private_net: [{ ip: "10.0.0.1" }],
  server_type: { name: "cx23" },
  location: { name: "fsn1" },
  labels: { env: "test" },
});
const input = {
  name: "node",
  serverType: "cx23",
  location: "fsn1",
  userData: (ip: string | null) => `ip=${ip}`,
  sshPublicKey: "ssh-rsa pub",
  extraSshKeyIds: ["5"],
  tags: { env: "test" },
  ports: [],
};

beforeEach(() => vi.resetAllMocks());

describe("Hetzner cloud provider", () => {
  it("maps fields and status", async () => {
    mocks.get.mockResolvedValue({ data: { server: server("migrating") } });
    expect(await createHetznerProvider("token").getServer("12")).toMatchObject({
      id: "12",
      status: "rebuilding",
      ipv4: "192.0.2.1",
      privateIpv4: "10.0.0.1",
      serverType: "cx23",
      location: "fsn1",
      tags: { env: "test" },
    });
  });

  it("creates a server with its new key and removes the key if creation fails", async () => {
    mocks.post
      .mockResolvedValueOnce({ data: { ssh_key: { id: 8 } } })
      .mockResolvedValueOnce({ data: { server: server() } });
    const result = await createHetznerProvider("token").createServer(input);
    expect(mocks.post.mock.calls[1][1]).toMatchObject({
      ssh_keys: [8, 5],
      image: "ubuntu-22.04",
      user_data: "ip=null",
      public_net: { enable_ipv4: true, enable_ipv6: false },
    });
    expect(result.keyPairName).toBe("8");
    mocks.post
      .mockReset()
      .mockResolvedValueOnce({ data: { ssh_key: { id: 9 } } })
      .mockRejectedValueOnce(new Error("failed"));
    mocks.delete.mockResolvedValue({});
    await expect(
      createHetznerProvider("token").createServer(input),
    ).rejects.toThrow("failed");
    expect(mocks.delete).toHaveBeenCalledWith("/ssh_keys/9", expect.anything());
  });

  it("returns null for not_found and rejects invalid IDs", async () => {
    mocks.get.mockRejectedValue({ code: "not_found" });
    const provider = createHetznerProvider("token");
    await expect(provider.getServer("12")).resolves.toBeNull();
    await expect(provider.getServer("abc")).rejects.toThrow(
      "Invalid resource ID",
    );
  });

  it("swallows SSH key deletion errors after deleting a server", async () => {
    mocks.delete
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("key error"));
    await createHetznerProvider("token").deleteServer("12", {
      keyPairName: "8",
      staticIpName: null,
    });
    expect(mocks.warn).toHaveBeenCalled();
  });

  it("maps server type prices and skips deprecated types", async () => {
    mocks.get.mockResolvedValue({
      data: {
        server_types: [
          {
            id: 1,
            name: "cx23",
            description: "small",
            cores: 2,
            memory: 4,
            disk: 40,
            architecture: "x86",
            deprecated: false,
            prices: [
              {
                location: "fsn1",
                included_traffic: 1_500_000_000,
                price_hourly: { gross: "0.01" },
                price_monthly: { gross: "5.00" },
              },
            ],
          },
          { name: "old", deprecated: true },
        ],
      },
    });
    await expect(
      createHetznerProvider("token").listServerTypes(),
    ).resolves.toMatchObject([
      {
        id: "cx23",
        includedTrafficGb: 2,
        prices: [
          { location: "fsn1", hourly: 0.01, monthly: 5, currency: "EUR" },
        ],
      },
    ]);
  });
});
