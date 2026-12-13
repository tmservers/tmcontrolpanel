import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  findFirst: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  groupsFindMany: vi.fn(),
  usersFindMany: vi.fn(),
  shareFindFirst: vi.fn(),
  shareCreate: vi.fn(),
  shareUpdate: vi.fn(),
  updateMany: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    _roles: string[],
    callback: (session: any) => Promise<unknown>,
  ) => {
    try {
      return { data: await callback({ user: { id: "u1", admin: false } }) };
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
    groups: { findMany: m.groupsFindMany },
    users: { findMany: m.usersFindMany },
    userDashboardShares: {
      findFirst: m.shareFindFirst,
      create: m.shareCreate,
      update: m.shareUpdate,
      updateMany: m.updateMany,
      deleteMany: m.deleteMany,
    },
  }),
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  withAudit: async (operation: (tx: any) => Promise<unknown>) =>
    operation({
      userDashboards: { update: m.update, create: m.create },
      userDashboardShares: {
        findFirst: m.shareFindFirst,
        create: m.shareCreate,
        update: m.shareUpdate,
        updateMany: m.updateMany,
        deleteMany: m.deleteMany,
      },
    }),
}));

import {
  addDashboardShare,
  deleteCustomDashboard,
  duplicateCustomDashboard,
  leaveSharedDashboard,
  removeDashboardShare,
  renameCustomDashboard,
  saveCustomDashboardLayout,
  updateDashboardShare,
} from "@/actions/database/custom-dashboards";

const id = "123e4567-e89b-42d3-a456-426614174000";
const shareId = "123e4567-e89b-42d3-a456-426614174001";
const layout = { version: 1 as const, widgets: [] };
const row = (userId = "u1", shares: { canEdit: boolean }[] = []) => ({
  id,
  name: "Dashboard",
  layout,
  updatedAt: new Date(),
  userId,
  user: { nickName: "Owner" },
  shares,
  _count: { shares: 0 },
});

beforeEach(() => {
  vi.clearAllMocks();
  m.findFirst.mockResolvedValue(null);
  m.update.mockResolvedValue({});
  m.create.mockResolvedValue({ id: shareId });
  m.groupsFindMany.mockResolvedValue([]);
  m.usersFindMany.mockResolvedValue([]);
  m.shareFindFirst.mockResolvedValue(null);
  m.shareCreate.mockResolvedValue({});
  m.shareUpdate.mockResolvedValue({});
  m.updateMany.mockResolvedValue({ count: 1 });
  m.deleteMany.mockResolvedValue({ count: 1 });
});

describe("custom dashboard actions", () => {
  it.each([
    ["save", () => saveCustomDashboardLayout(id, layout)],
    ["rename", () => renameCustomDashboard(id, "New name")],
    ["delete", () => deleteCustomDashboard(id)],
  ])(
    "returns DashboardNotFound for missing dashboard (%s)",
    async (_name, run) => {
      expect(await run()).toMatchObject({
        error: "Dashboard not found",
        code: "DashboardNotFound",
      });
      expect(m.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id,
            deletedAt: null,
            OR: [
              { userId: "u1" },
              {
                shares: {
                  some: {
                    OR: [
                      { userId: "u1" },
                      { group: { groupMembers: { some: { userId: "u1" } } } },
                    ],
                  },
                },
              },
            ],
          },
        }),
      );
      expect(m.update).not.toHaveBeenCalled();
    },
  );
  it("rejects an invalid layout before querying the database", async () => {
    expect(
      (await saveCustomDashboardLayout(id, { version: 2, widgets: [] } as any))
        .error,
    ).toBeDefined();
    expect(m.findFirst).not.toHaveBeenCalled();
    expect(m.update).not.toHaveBeenCalled();
  });
  it("allows an owner to save, rename, and soft-delete", async () => {
    m.findFirst.mockResolvedValue(row());
    await saveCustomDashboardLayout(id, layout);
    await renameCustomDashboard(id, "Changed");
    await deleteCustomDashboard(id);
    expect(m.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id },
        data: { deletedAt: expect.any(Date) },
      }),
    );
    expect(m.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: "Changed" } }),
    );
  });
  it("allows an edit share to save but not rename or delete", async () => {
    m.findFirst.mockResolvedValue(row("owner", [{ canEdit: true }]));
    expect((await saveCustomDashboardLayout(id, layout)).error).toBeUndefined();
    expect(await renameCustomDashboard(id, "Changed")).toMatchObject({
      error: "Only the owner of this dashboard can do that",
      code: "Unauthorized",
    });
    expect(await deleteCustomDashboard(id)).toMatchObject({
      error: "Only the owner of this dashboard can do that",
      code: "Unauthorized",
    });
  });
  it("denies saves to view shares and lets them duplicate into their own dashboard", async () => {
    m.findFirst.mockImplementation(async (args: any) =>
      args.where.id === id ? row("owner", [{ canEdit: false }]) : row(),
    );
    expect(await saveCustomDashboardLayout(id, layout)).toMatchObject({
      error: "You can only view this dashboard",
      code: "Unauthorized",
    });
    m.create.mockResolvedValueOnce({ id: shareId });
    expect((await duplicateCustomDashboard(id)).error).toBeUndefined();
    expect(m.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "u1",
          name: "Dashboard (copy)",
        }),
      }),
    );
  });
  it("rejects share targets outside the candidates", async () => {
    m.findFirst.mockResolvedValue(row());
    expect(
      await addDashboardShare(id, {
        type: "user",
        targetId: shareId,
        canEdit: false,
      }),
    ).toMatchObject({ code: "Unauthorized" });
    expect(m.shareCreate).not.toHaveBeenCalled();
  });
  it("accepts a group candidate", async () => {
    m.findFirst.mockResolvedValue(row());
    m.groupsFindMany.mockResolvedValue([{ id: shareId, name: "Group" }]);
    expect(
      (
        await addDashboardShare(id, {
          type: "group",
          targetId: shareId,
          canEdit: true,
        })
      ).error,
    ).toBeUndefined();
    expect(m.shareCreate).toHaveBeenCalledWith({
      data: { dashboardId: id, groupId: shareId, canEdit: true },
    });
  });
  it("rejects share changes by non-owners", async () => {
    m.findFirst.mockResolvedValue(row("owner", [{ canEdit: true }]));
    expect(
      await addDashboardShare(id, {
        type: "group",
        targetId: shareId,
        canEdit: true,
      }),
    ).toMatchObject({ code: "Unauthorized" });
    expect(await updateDashboardShare(id, shareId, false)).toMatchObject({
      code: "Unauthorized",
    });
  });
  it("scopes share updates and removals to the dashboard and reports missing shares", async () => {
    m.findFirst.mockResolvedValue(row());
    m.updateMany.mockResolvedValue({ count: 0 });
    m.deleteMany.mockResolvedValue({ count: 0 });
    expect(await updateDashboardShare(id, shareId, true)).toMatchObject({
      error: "Share not found",
      code: "NotFound",
    });
    expect(m.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: shareId, dashboardId: id } }),
    );
    expect(await removeDashboardShare(id, shareId)).toMatchObject({
      error: "Share not found",
      code: "NotFound",
    });
    expect(m.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: shareId, dashboardId: id } }),
    );
  });
  it("prevents owners from leaving and reports group-only access", async () => {
    m.findFirst.mockResolvedValueOnce(row());
    expect(await leaveSharedDashboard(id)).toMatchObject({
      code: "ValidationError",
      error: "You own this dashboard",
    });
    m.findFirst.mockResolvedValueOnce(row("owner", [{ canEdit: false }]));
    m.deleteMany.mockResolvedValue({ count: 0 });
    expect(await leaveSharedDashboard(id)).toMatchObject({
      code: "ValidationError",
      error: expect.stringContaining("shared with one of your groups"),
    });
  });
  it("leaves a direct share using dashboard and caller ids", async () => {
    m.findFirst.mockResolvedValue(row("owner", [{ canEdit: false }]));
    expect((await leaveSharedDashboard(id)).error).toBeUndefined();
    expect(m.deleteMany).toHaveBeenCalledWith({
      where: { dashboardId: id, userId: "u1" },
    });
  });
});
