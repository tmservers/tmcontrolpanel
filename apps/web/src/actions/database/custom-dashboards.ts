"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import {
  type DashboardLayout,
  type DashboardShareInput,
  dashboardIdSchema,
  dashboardLayoutSchema,
  dashboardNameSchema,
  dashboardShareSchema,
  emptyDashboardLayout,
} from "@/lib/custom-dashboards";
import { getClient } from "@/lib/dbclient";
import {
  type CustomDashboard,
  findAccessibleDashboard,
  findShareCandidates,
  toCustomDashboard,
} from "@/services/database/custom-dashboards";
import { ServerError, ServerResponse } from "@/types/responses";
import { z } from "zod";
import { withAudit } from "./server-only/audit-logs";

const shareIdSchema = z.string().uuid();

// Re-reads a dashboard as the caller sees it, after a write
async function readBack(userId: string, id: string) {
  return toCustomDashboard(await findAccessibleDashboard(userId, id), userId);
}

export async function createCustomDashboard(
  name: string,
  layout?: DashboardLayout,
): Promise<ServerResponse<CustomDashboard>> {
  return doServerActionWithAuth([], async (session) => {
    const data = {
      userId: session.user.id,
      name: dashboardNameSchema.parse(name),
      layout: layout
        ? dashboardLayoutSchema.parse(layout)
        : emptyDashboardLayout(),
    };
    const row = await withAudit(
      (tx) => tx.userDashboards.create({ data, select: { id: true } }),
      (row) => [
        session.user.id,
        row.id,
        "dashboard.create",
        { name: data.name },
      ],
    );
    return readBack(session.user.id, row.id);
  });
}

// Owner and users with edit access
export async function saveCustomDashboardLayout(
  id: string,
  layout: DashboardLayout,
): Promise<ServerResponse<CustomDashboard>> {
  return doServerActionWithAuth([], async (session) => {
    const dashboardId = dashboardIdSchema.parse(id);
    const parsed = dashboardLayoutSchema.parse(layout);
    await findAccessibleDashboard(session.user.id, dashboardId, "edit");
    // Layout saves are frequent and low-stakes, so they skip the audit log
    await getClient().userDashboards.update({
      where: { id: dashboardId },
      data: { layout: parsed },
    });
    return readBack(session.user.id, dashboardId);
  });
}

export async function renameCustomDashboard(
  id: string,
  name: string,
): Promise<ServerResponse<CustomDashboard>> {
  return doServerActionWithAuth([], async (session) => {
    const dashboardId = dashboardIdSchema.parse(id);
    const newName = dashboardNameSchema.parse(name);
    const current = await findAccessibleDashboard(
      session.user.id,
      dashboardId,
      "owner",
    );
    await withAudit(
      (tx) =>
        tx.userDashboards.update({
          where: { id: dashboardId },
          data: { name: newName },
        }),
      () => [
        session.user.id,
        dashboardId,
        "dashboard.rename",
        { from: current.name, to: newName },
      ],
    );
    return readBack(session.user.id, dashboardId);
  });
}

// Anyone who can open a dashboard may copy it into a dashboard of their own
export async function duplicateCustomDashboard(
  id: string,
): Promise<ServerResponse<CustomDashboard>> {
  return doServerActionWithAuth([], async (session) => {
    const source = toCustomDashboard(
      await findAccessibleDashboard(
        session.user.id,
        dashboardIdSchema.parse(id),
      ),
      session.user.id,
    );
    const name = `${source.name} (copy)`.slice(0, 100);
    const row = await withAudit(
      (tx) =>
        tx.userDashboards.create({
          data: { userId: session.user.id, name, layout: source.layout },
          select: { id: true },
        }),
      (row) => [
        session.user.id,
        row.id,
        "dashboard.duplicate",
        { from: source.id, name },
      ],
    );
    return readBack(session.user.id, row.id);
  });
}

export async function deleteCustomDashboard(
  id: string,
): Promise<ServerResponse<void>> {
  return doServerActionWithAuth([], async (session) => {
    const dashboardId = dashboardIdSchema.parse(id);
    const current = await findAccessibleDashboard(
      session.user.id,
      dashboardId,
      "owner",
    );
    await withAudit(
      (tx) =>
        tx.userDashboards.update({
          where: { id: dashboardId },
          data: { deletedAt: new Date() },
        }),
      () => [
        session.user.id,
        dashboardId,
        "dashboard.delete",
        { name: current.name },
      ],
    );
  });
}

// Owner only; the target must be one the owner may share with (their groups and those groups' members)
export async function addDashboardShare(
  id: string,
  input: DashboardShareInput,
): Promise<ServerResponse<void>> {
  return doServerActionWithAuth([], async (session) => {
    const dashboardId = dashboardIdSchema.parse(id);
    const share = dashboardShareSchema.parse(input);
    await findAccessibleDashboard(session.user.id, dashboardId, "owner");

    const candidates = await findShareCandidates(
      session.user.id,
      session.user.admin,
    );
    const allowed =
      share.type === "group"
        ? candidates.groups.some((g) => g.id === share.targetId)
        : candidates.users.some((u) => u.id === share.targetId);
    if (!allowed) {
      throw new ServerError(
        "You can only share with your groups and their members",
        "Unauthorized",
      );
    }

    const target =
      share.type === "group"
        ? { groupId: share.targetId }
        : { userId: share.targetId };
    const existing = await getClient().userDashboardShares.findFirst({
      where: { dashboardId, ...target },
      select: { id: true },
    });
    await withAudit(
      (tx) =>
        existing
          ? tx.userDashboardShares.update({
              where: { id: existing.id },
              data: { canEdit: share.canEdit },
            })
          : tx.userDashboardShares.create({
              data: { dashboardId, ...target, canEdit: share.canEdit },
            }),
      () => [
        session.user.id,
        dashboardId,
        "dashboard.share",
        { ...target, canEdit: share.canEdit },
      ],
    );
  });
}

// Owner only: switch a share between view and edit
export async function updateDashboardShare(
  id: string,
  shareId: string,
  canEdit: boolean,
): Promise<ServerResponse<void>> {
  return doServerActionWithAuth([], async (session) => {
    const dashboardId = dashboardIdSchema.parse(id);
    const parsedShareId = shareIdSchema.parse(shareId);
    const parsedCanEdit = z.boolean().parse(canEdit);
    await findAccessibleDashboard(session.user.id, dashboardId, "owner");
    await withAudit(
      async (tx) => {
        // Scoped to the dashboard so a share id from another dashboard can't be touched
        const { count } = await tx.userDashboardShares.updateMany({
          where: { id: parsedShareId, dashboardId },
          data: { canEdit: parsedCanEdit },
        });
        if (count === 0) throw new ServerError("Share not found", "NotFound");
      },
      () => [
        session.user.id,
        dashboardId,
        "dashboard.share.update",
        { shareId: parsedShareId, canEdit: parsedCanEdit },
      ],
    );
  });
}

// Owner only; recipients use leaveSharedDashboard
export async function removeDashboardShare(
  id: string,
  shareId: string,
): Promise<ServerResponse<void>> {
  return doServerActionWithAuth([], async (session) => {
    const dashboardId = dashboardIdSchema.parse(id);
    const parsedShareId = shareIdSchema.parse(shareId);
    await findAccessibleDashboard(session.user.id, dashboardId, "owner");
    await withAudit(
      async (tx) => {
        const { count } = await tx.userDashboardShares.deleteMany({
          where: { id: parsedShareId, dashboardId },
        });
        if (count === 0) throw new ServerError("Share not found", "NotFound");
      },
      () => [
        session.user.id,
        dashboardId,
        "dashboard.share.remove",
        { shareId: parsedShareId },
      ],
    );
  });
}

// A recipient stops seeing a dashboard shared with them directly
export async function leaveSharedDashboard(
  id: string,
): Promise<ServerResponse<void>> {
  return doServerActionWithAuth([], async (session) => {
    const dashboardId = dashboardIdSchema.parse(id);
    const { access } = await findAccessibleDashboard(
      session.user.id,
      dashboardId,
    );
    if (access === "owner") {
      throw new ServerError("You own this dashboard", "ValidationError");
    }
    await withAudit(
      async (tx) => {
        const { count } = await tx.userDashboardShares.deleteMany({
          where: { dashboardId, userId: session.user.id },
        });
        if (count === 0) {
          throw new ServerError(
            "This dashboard is shared with one of your groups; ask the owner to remove it",
            "ValidationError",
          );
        }
      },
      () => [session.user.id, dashboardId, "dashboard.leave", {}],
    );
  });
}
