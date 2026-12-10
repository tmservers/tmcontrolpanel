import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  cloud: {
    findFirst: vi.fn(),
    upsert: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
  },
  legacy: {
    findFirst: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
  },
  controllersDeleteMany: vi.fn(),
  getHetznerServer: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    cloudServers: m.cloud,
    hetznerServers: m.legacy,
    serverControllers: { deleteMany: m.controllersDeleteMany },
  }),
}));
vi.mock("@/actions/hetzner/util", () => ({
  getHetznerServer: m.getHetznerServer,
}));
vi.mock("@/lib/hetzner", () => ({
  encryptHetznerToken: (value: string) => Buffer.from(value).toString("base64"),
  decryptHetznerToken: (value: string) =>
    Buffer.from(value, "base64").toString(),
}));

import {
  createDBHetznerServer,
  deleteDBHetznerServer,
  getDBHetznerServer,
} from "@/actions/database/server-only/hetzner-servers";

const legacyRecord = {
  publicKey: "public-pem",
  privateKey: Buffer.from("private-pem"),
  hostKeyFingerprint: "SHA256:fingerprint",
};
const cloudRecord = {
  id: "cloud-id",
  publicKey: "public-pem",
  privateKey: Buffer.from("private-pem"),
  hostKeyFingerprint: "SHA256:fingerprint",
};

beforeEach(() => {
  vi.clearAllMocks();
  m.cloud.findFirst.mockResolvedValue(null);
  m.cloud.upsert.mockResolvedValue(cloudRecord);
  m.cloud.create.mockResolvedValue({});
  m.cloud.deleteMany.mockResolvedValue({ count: 1 });
  m.legacy.findFirst.mockResolvedValue(null);
  m.legacy.create.mockResolvedValue({});
  m.legacy.deleteMany.mockResolvedValue({ count: 1 });
  m.controllersDeleteMany.mockResolvedValue({ count: 1 });
  m.getHetznerServer.mockResolvedValue({});
});

describe("Hetzner machine records", () => {
  it("returns a cloud record without checking legacy storage or the API", async () => {
    m.cloud.findFirst.mockResolvedValue(cloudRecord);
    await expect(getDBHetznerServer("project-a", 42)).resolves.toMatchObject({
      cloudServerId: "cloud-id",
      hetznerId: 42,
      privateKey: Buffer.from("private-pem"),
    });
    expect(m.legacy.findFirst).not.toHaveBeenCalled();
    expect(m.getHetznerServer).not.toHaveBeenCalled();
    expect(m.cloud.upsert).not.toHaveBeenCalled();
  });

  it("copies a legacy record after the machine is verified", async () => {
    m.legacy.findFirst.mockResolvedValue(legacyRecord);
    await getDBHetznerServer("project-a", 42);
    expect(m.getHetznerServer).toHaveBeenCalledWith("project-a", 42);
    expect(m.cloud.upsert).toHaveBeenCalledWith({
      where: {
        projectId_externalId: { projectId: "project-a", externalId: "42" },
      },
      create: {
        projectId: "project-a",
        provider: "hetzner",
        externalId: "42",
        ...legacyRecord,
      },
      update: {},
    });
  });

  it("does not copy a legacy record when machine verification fails", async () => {
    const error = new Error("machine is not in this project");
    m.legacy.findFirst.mockResolvedValue(legacyRecord);
    m.getHetznerServer.mockRejectedValue(error);
    await expect(getDBHetznerServer("project-a", 42)).rejects.toBe(error);
    expect(m.cloud.upsert).not.toHaveBeenCalled();
  });

  it("returns null when neither table has the machine", async () => {
    await expect(getDBHetznerServer("project-a", 42)).resolves.toBeNull();
    expect(m.cloud.upsert).not.toHaveBeenCalled();
    expect(m.getHetznerServer).not.toHaveBeenCalled();
  });

  it("writes both tables with the same encrypted private key", async () => {
    await createDBHetznerServer("project-a", {
      hetznerId: 42,
      publicKey: "public-pem",
      privateKey: "private-pem",
    });
    const encrypted = Buffer.from("private-pem").toString("base64");
    expect(m.cloud.create).toHaveBeenCalledWith({
      data: {
        projectId: "project-a",
        provider: "hetzner",
        externalId: "42",
        publicKey: "public-pem",
        privateKey: new Uint8Array(Buffer.from(encrypted, "base64")),
      },
    });
    expect(m.legacy.create).toHaveBeenCalledWith({
      data: {
        hetznerId: 42,
        publicKey: "public-pem",
        privateKey: new Uint8Array(Buffer.from(encrypted, "base64")),
      },
    });
    expect(m.cloud.create.mock.calls[0][0].data.privateKey).toEqual(
      m.legacy.create.mock.calls[0][0].data.privateKey,
    );
  });

  it("deletes from both tables with project scoped cloud records", async () => {
    await deleteDBHetznerServer("project-a", 42);
    expect(m.cloud.deleteMany).toHaveBeenCalledWith({
      where: {
        projectId: "project-a",
        provider: "hetzner",
        externalId: "42",
      },
    });
    expect(m.legacy.deleteMany).toHaveBeenCalledWith({
      where: { hetznerId: 42 },
    });
    expect(m.controllersDeleteMany).toHaveBeenCalledWith({
      where: { projectId: "project-a", cloudServerId: "42" },
    });
  });
});
