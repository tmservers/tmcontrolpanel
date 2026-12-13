import { doServerActionWithAuth } from "@/lib/actions";
import {
  type DashboardLayout,
  type DashboardWidget,
  readDashboardLayout,
} from "@/lib/custom-dashboards";
import { getClient } from "@/lib/dbclient";
import { ServerError, ServerResponse } from "@/types/responses";
import "server-only";

export interface CustomDashboardSummary {
  id: string;
  name: string;
  widgetCount: number;
  // For the preview on the dashboards page
  widgets: DashboardWidget[];
  updatedAt: Date;
}

export interface CustomDashboard {
  id: string;
  name: string;
  layout: DashboardLayout;
  updatedAt: Date;
}

const dashboardSelect = {
  id: true,
  name: true,
  layout: true,
  updatedAt: true,
} as const;

// Single place that decides who may open a dashboard; sharing will extend this
export async function findAccessibleDashboard(userId: string, id: string) {
  const row = await getClient().userDashboards.findFirst({
    where: { id, userId, deletedAt: null },
    select: dashboardSelect,
  });
  if (!row) throw new ServerError("Dashboard not found", "DashboardNotFound");
  return row;
}

export function toCustomDashboard(row: {
  id: string;
  name: string;
  layout: unknown;
  updatedAt: Date;
}): CustomDashboard {
  return {
    id: row.id,
    name: row.name,
    layout: readDashboardLayout(row.layout),
    updatedAt: row.updatedAt,
  };
}

export async function getCustomDashboards(): Promise<
  ServerResponse<CustomDashboardSummary[]>
> {
  return doServerActionWithAuth([], async (session) => {
    const rows = await getClient().userDashboards.findMany({
      where: { userId: session.user.id, deletedAt: null },
      select: dashboardSelect,
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((row) => {
      const { widgets } = readDashboardLayout(row.layout);
      return {
        id: row.id,
        name: row.name,
        widgetCount: widgets.length,
        widgets,
        updatedAt: row.updatedAt,
      };
    });
  });
}

export async function getCustomDashboard(
  id: string,
): Promise<ServerResponse<CustomDashboard>> {
  return doServerActionWithAuth([], async (session) =>
    toCustomDashboard(await findAccessibleDashboard(session.user.id, id)),
  );
}

export interface DashboardServer {
  id: string;
  name: string;
}

// Servers the user may put on a dashboard: every server for a panel admin, else direct and group servers
export async function getDashboardServers(): Promise<
  ServerResponse<DashboardServer[]>
> {
  return doServerActionWithAuth([], async (session) => {
    const { user } = session;
    const ids = user.admin
      ? undefined
      : [
          ...new Set([
            ...user.servers.map((s) => s.id),
            ...user.groups.flatMap((g) => g.servers.map((s) => s.id)),
          ]),
        ];
    return getClient().servers.findMany({
      where: { deletedAt: null, ...(ids && { id: { in: ids } }) },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  });
}
