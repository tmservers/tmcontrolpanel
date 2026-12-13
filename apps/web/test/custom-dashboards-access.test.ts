import { beforeEach, describe, expect, it, vi } from "vitest";

const findFirst = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({ userDashboards: { findFirst } }),
}));

import { findAccessibleDashboard } from "@/services/database/custom-dashboards";

const id = "123e4567-e89b-42d3-a456-426614174000";
const row = (userId: string, shares: { canEdit: boolean }[] = []) => ({
  id,
  name: "Dashboard",
  layout: { version: 1, widgets: [] },
  updatedAt: new Date(),
  userId,
  user: { nickName: "Owner" },
  shares,
  _count: { shares: 0 },
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("findAccessibleDashboard", () => {
  it("looks up owned or directly/group shared dashboards and selects caller shares", async () => {
    findFirst.mockResolvedValue(row("owner", [{ canEdit: true }]));
    expect(await findAccessibleDashboard("u1", id, "edit")).toMatchObject({
      access: "edit",
    });
    expect(findFirst).toHaveBeenCalledWith(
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
        select: expect.objectContaining({
          userId: true,
          user: { select: { nickName: true } },
          shares: {
            where: {
              OR: [
                { userId: "u1" },
                { group: { groupMembers: { some: { userId: "u1" } } } },
              ],
            },
            select: { canEdit: true },
          },
          _count: { select: { shares: true } },
        }),
      }),
    );
  });
  it("identifies owners and enforces the requested access level", async () => {
    findFirst.mockResolvedValue(row("u1"));
    expect((await findAccessibleDashboard("u1", id, "owner")).access).toBe(
      "owner",
    );
    findFirst.mockResolvedValue(row("owner", [{ canEdit: false }]));
    await expect(
      findAccessibleDashboard("u1", id, "edit"),
    ).rejects.toMatchObject({
      message: "You can only view this dashboard",
      name: "Unauthorized",
    });
  });
  it("returns DashboardNotFound when no accessible row exists", async () => {
    findFirst.mockResolvedValue(null);
    await expect(findAccessibleDashboard("u1", id)).rejects.toMatchObject({
      message: "Dashboard not found",
      name: "DashboardNotFound",
    });
  });
});
