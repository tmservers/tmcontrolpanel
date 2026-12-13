import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  findFirst: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    _roles: string[],
    callback: (session: { user: { id: string } }) => Promise<unknown>,
  ) => {
    try {
      return { data: await callback({ user: { id: "u1" } }) };
    } catch (error) {
      return { error: (error as Error).message, code: (error as Error).name };
    }
  },
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    userDashboards: {
      findFirst: m.findFirst,
      update: m.update,
      create: m.create,
    },
  }),
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  withAudit: async (
    operation: (tx: {
      userDashboards: { update: typeof m.update };
    }) => Promise<unknown>,
  ) => operation({ userDashboards: { update: m.update } }),
}));

import {
  deleteCustomDashboard,
  renameCustomDashboard,
  saveCustomDashboardLayout,
} from "@/actions/database/custom-dashboards";

const id = "123e4567-e89b-42d3-a456-426614174000";
const layout = { version: 1 as const, widgets: [] };

beforeEach(() => {
  vi.clearAllMocks();
  m.findFirst.mockResolvedValue(null);
});

describe("custom dashboard actions", () => {
  it.each([
    ["save", () => saveCustomDashboardLayout(id, layout)],
    ["rename", () => renameCustomDashboard(id, "New name")],
    ["delete", () => deleteCustomDashboard(id)],
  ])(
    "returns DashboardNotFound for scoped missing dashboards (%s)",
    async (_name, run) => {
      const response = await run();
      expect(response).toMatchObject({
        error: "Dashboard not found",
        code: "DashboardNotFound",
      });
      expect(m.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id, userId: "u1", deletedAt: null },
        }),
      );
      expect(m.update).not.toHaveBeenCalled();
    },
  );

  it("rejects an invalid layout without touching the database", async () => {
    const response = await saveCustomDashboardLayout(id, {
      version: 2,
      widgets: [],
    } as any);
    expect(response.error).toBeDefined();
    expect(m.findFirst).not.toHaveBeenCalled();
    expect(m.update).not.toHaveBeenCalled();
  });

  it("soft-deletes with deletedAt instead of deleting the row", async () => {
    m.findFirst.mockResolvedValue({
      id,
      name: "Dashboard",
      layout,
      updatedAt: new Date(),
    });
    await deleteCustomDashboard(id);
    expect(m.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id },
        data: { deletedAt: expect.any(Date) },
      }),
    );
    expect(m).not.toHaveProperty("delete");
  });
});
