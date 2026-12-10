import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  connect: vi.fn(),
  cloudFind: vi.fn(),
  projectFind: vi.fn(),
  adopt: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cloud/machine-ssh", () => ({ connectToMachine: m.connect }));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    cloudServers: { findUnique: m.cloudFind },
    cloudProjects: { findFirst: m.projectFind },
  }),
}));
vi.mock("@/actions/database/server-only/hetzner-servers", () => ({
  getDBHetznerServer: m.adopt,
}));

import { connectToCloudMachine } from "@/actions/cloud/server-only/machines";

const server = { id: "12345", ipv4: "1.2.3.4" };

beforeEach(() => {
  vi.clearAllMocks();
  m.connect.mockResolvedValue({});
  m.cloudFind.mockResolvedValue(null);
  m.projectFind.mockResolvedValue({ provider: "hetzner" });
});

describe("connectToCloudMachine", () => {
  it("adopts a legacy Hetzner key for a numeric id without a cloud row", async () => {
    await connectToCloudMachine("project1", server as never);
    expect(m.adopt).toHaveBeenCalledWith("project1", 12345);
    expect(m.connect).toHaveBeenCalledWith("project1", "12345", "1.2.3.4");
  });

  it("skips adoption when the cloud machine row already exists", async () => {
    m.cloudFind.mockResolvedValueOnce({ id: "row" });
    await connectToCloudMachine("project1", server as never);
    expect(m.adopt).not.toHaveBeenCalled();
  });

  it("skips adoption when the server id is not numeric", async () => {
    await connectToCloudMachine("project1", {
      ...server,
      id: "machine-x",
    } as never);
    expect(m.cloudFind).not.toHaveBeenCalled();
    expect(m.adopt).not.toHaveBeenCalled();
  });

  it.each(["lightsail", "custom"])(
    "skips adoption for a %s project",
    async (provider) => {
      m.projectFind.mockResolvedValueOnce({ provider });
      await connectToCloudMachine("project1", server as never);
      expect(m.adopt).not.toHaveBeenCalled();
      expect(m.connect).toHaveBeenCalledWith("project1", "12345", "1.2.3.4");
    },
  );
});
