import {
  getDashboardActivity,
  getDashboardAdminStats,
  getDashboardCloudProjects,
} from "@/services/dashboard";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: {} as any,
  count: vi.fn(),
  findMany: vi.fn(),
  getCloudProvider: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({
  withAuth: async () => ({ user: mocks.user }),
}));
vi.mock("@/lib/cloud/registry", () => ({
  getCloudProvider: mocks.getCloudProvider,
}));
vi.mock("@/lib/dbclient", () => {
  const model = { count: mocks.count, findMany: mocks.findMany };
  return {
    getClient: () =>
      new Proxy({}, { get: () => model }) as Record<string, typeof model>,
  };
});
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));

const cloudServer = (id: string) => ({
  id,
  name: `tm-${id}`,
  status: "running",
  serverType: "cx22",
  location: "Nuremberg",
  ipv4: "1.2.3.4",
  createdAt: "2026-10-01T00:00:00+00:00",
  tags: { superadmin_password: "secret" },
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.count.mockResolvedValue(0);
  mocks.findMany.mockResolvedValue([]);
  mocks.user = {
    id: "user",
    admin: false,
    permissions: [],
    servers: [{ id: "direct", name: "Direct", role: "Moderator" }],
    groups: [{ id: "g", role: "Member", servers: [{ id: "grouped" }] }],
    projects: [],
  };
  mocks.getCloudProvider.mockImplementation(async (id: string) => ({
    listServers: async () => {
      if (id === "broken") throw new Error("Invalid token");
      return [cloudServer("machine-1")];
    },
  }));
});

it("keeps panel totals from non-admins", async () => {
  expect((await getDashboardAdminStats()).error).toBe("Unauthorized");
  expect(mocks.count).not.toHaveBeenCalled();
});

it("scopes activity to the servers the user can open", async () => {
  await getDashboardActivity();
  for (const [args] of mocks.count.mock.calls) {
    expect(args.where.serverId).toEqual({ in: ["direct", "grouped"] });
  }
});

it("drops credential labels and isolates failing projects", async () => {
  mocks.user.projects = [
    { id: "ok", name: "Ok", role: "Moderator" },
    { id: "broken", name: "Broken", role: "Admin", provider: "lightsail" },
  ];

  const { data } = await getDashboardCloudProjects();

  expect(data[0].servers[0]).not.toHaveProperty("labels");
  expect(data[0].servers[0]).not.toHaveProperty("tags");
  expect(JSON.stringify(data)).not.toContain("secret");
  expect(data[0].servers[0]).toMatchObject({
    type: "cx22",
    location: "Nuremberg",
  });
  expect(data[1].provider).toBe("lightsail");
  expect(data[1]).toMatchObject({ servers: [], error: "Invalid token" });
});
