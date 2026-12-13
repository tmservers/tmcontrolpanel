"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import {
  type DashboardLayout,
  dashboardIdSchema,
  dashboardLayoutSchema,
  dashboardNameSchema,
  emptyDashboardLayout,
} from "@/lib/custom-dashboards";
import { getClient } from "@/lib/dbclient";
import {
  type CustomDashboard,
  findAccessibleDashboard,
  toCustomDashboard,
} from "@/services/database/custom-dashboards";
import { ServerResponse } from "@/types/responses";
import { withAudit } from "./server-only/audit-logs";

const select = { id: true, name: true, layout: true, updatedAt: true };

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
      (tx) => tx.userDashboards.create({ data, select }),
      (row) => [
        session.user.id,
        row.id,
        "dashboard.create",
        { name: row.name },
      ],
    );
    return toCustomDashboard(row);
  });
}

export async function saveCustomDashboardLayout(
  id: string,
  layout: DashboardLayout,
): Promise<ServerResponse<CustomDashboard>> {
  return doServerActionWithAuth([], async (session) => {
    const dashboardId = dashboardIdSchema.parse(id);
    const parsed = dashboardLayoutSchema.parse(layout);
    await findAccessibleDashboard(session.user.id, dashboardId);
    // Layout saves are frequent and low-stakes, so they skip the audit log
    const row = await getClient().userDashboards.update({
      where: { id: dashboardId },
      data: { layout: parsed },
      select,
    });
    return toCustomDashboard(row);
  });
}

export async function renameCustomDashboard(
  id: string,
  name: string,
): Promise<ServerResponse<CustomDashboard>> {
  return doServerActionWithAuth([], async (session) => {
    const dashboardId = dashboardIdSchema.parse(id);
    const newName = dashboardNameSchema.parse(name);
    const current = await findAccessibleDashboard(session.user.id, dashboardId);
    const row = await withAudit(
      (tx) =>
        tx.userDashboards.update({
          where: { id: dashboardId },
          data: { name: newName },
          select,
        }),
      () => [
        session.user.id,
        dashboardId,
        "dashboard.rename",
        { from: current.name, to: newName },
      ],
    );
    return toCustomDashboard(row);
  });
}

export async function duplicateCustomDashboard(
  id: string,
): Promise<ServerResponse<CustomDashboard>> {
  return doServerActionWithAuth([], async (session) => {
    const source = toCustomDashboard(
      await findAccessibleDashboard(
        session.user.id,
        dashboardIdSchema.parse(id),
      ),
    );
    const name = `${source.name} (copy)`.slice(0, 100);
    const row = await withAudit(
      (tx) =>
        tx.userDashboards.create({
          data: { userId: session.user.id, name, layout: source.layout },
          select,
        }),
      (row) => [
        session.user.id,
        row.id,
        "dashboard.duplicate",
        { from: source.id, name },
      ],
    );
    return toCustomDashboard(row);
  });
}

export async function deleteCustomDashboard(
  id: string,
): Promise<ServerResponse<void>> {
  return doServerActionWithAuth([], async (session) => {
    const dashboardId = dashboardIdSchema.parse(id);
    const current = await findAccessibleDashboard(session.user.id, dashboardId);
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
