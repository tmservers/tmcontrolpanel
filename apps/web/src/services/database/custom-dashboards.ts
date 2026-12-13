import { doServerActionWithAuth } from "@/lib/actions";
import {
  type DashboardLayout,
  type DashboardWidget,
  readDashboardLayout,
} from "@/lib/custom-dashboards";
import { getClient } from "@/lib/dbclient";
import { ServerError, ServerResponse } from "@/types/responses";
import "server-only";

// owner: everything; edit: save the layout; view: open and duplicate
export type DashboardAccess = "owner" | "edit" | "view";

const ACCESS_RANK: Record<DashboardAccess, number> = {
  view: 0,
  edit: 1,
  owner: 2,
};

export interface CustomDashboardSummary {
  id: string;
  name: string;
  widgetCount: number;
  // For the preview on the dashboards page
  widgets: DashboardWidget[];
  updatedAt: Date;
  access: DashboardAccess;
  ownerName: string;
  // Number of shares; only counted for the owner
  shareCount: number;
}

export interface CustomDashboard {
  id: string;
  name: string;
  layout: DashboardLayout;
  updatedAt: Date;
  access: DashboardAccess;
  ownerName: string;
}

// Shares that reach this user: directly, or through a group they're a member of
const sharesFor = (userId: string) => ({
  OR: [{ userId }, { group: { groupMembers: { some: { userId } } } }],
});

const dashboardSelect = (userId: string) =>
  ({
    id: true,
    name: true,
    layout: true,
    updatedAt: true,
    userId: true,
    user: { select: { nickName: true } },
    shares: { where: sharesFor(userId), select: { canEdit: true } },
    _count: { select: { shares: true } },
  }) as const;

type DashboardRow = {
  id: string;
  name: string;
  layout: unknown;
  updatedAt: Date;
  userId: string;
  user: { nickName: string };
  shares: { canEdit: boolean }[];
  _count: { shares: number };
};

const accessOf = (row: DashboardRow, userId: string): DashboardAccess =>
  row.userId === userId
    ? "owner"
    : row.shares.some((s) => s.canEdit)
      ? "edit"
      : "view";

// The one place that decides who may do what with a dashboard; throws "not found" otherwise
export async function findAccessibleDashboard(
  userId: string,
  id: string,
  need: DashboardAccess = "view",
) {
  const row = await getClient().userDashboards.findFirst({
    where: {
      id,
      deletedAt: null,
      OR: [{ userId }, { shares: { some: sharesFor(userId) } }],
    },
    select: dashboardSelect(userId),
  });
  if (!row) throw new ServerError("Dashboard not found", "DashboardNotFound");
  const access = accessOf(row, userId);
  if (ACCESS_RANK[access] < ACCESS_RANK[need]) {
    throw new ServerError(
      need === "owner"
        ? "Only the owner of this dashboard can do that"
        : "You can only view this dashboard",
      "Unauthorized",
    );
  }
  return { ...row, access };
}

export function toCustomDashboard(
  row: DashboardRow,
  userId: string,
): CustomDashboard {
  return {
    id: row.id,
    name: row.name,
    layout: readDashboardLayout(row.layout),
    updatedAt: row.updatedAt,
    access: accessOf(row, userId),
    ownerName: row.user.nickName,
  };
}

export async function getCustomDashboards(): Promise<
  ServerResponse<CustomDashboardSummary[]>
> {
  return doServerActionWithAuth([], async (session) => {
    const userId = session.user.id;
    const rows = await getClient().userDashboards.findMany({
      where: {
        deletedAt: null,
        OR: [{ userId }, { shares: { some: sharesFor(userId) } }],
      },
      select: dashboardSelect(userId),
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((row) => {
      const { widgets } = readDashboardLayout(row.layout);
      const access = accessOf(row, userId);
      return {
        id: row.id,
        name: row.name,
        widgetCount: widgets.length,
        widgets,
        updatedAt: row.updatedAt,
        access,
        ownerName: row.user.nickName,
        shareCount: access === "owner" ? row._count.shares : 0,
      };
    });
  });
}

export async function getCustomDashboard(
  id: string,
): Promise<ServerResponse<CustomDashboard>> {
  return doServerActionWithAuth([], async (session) =>
    toCustomDashboard(
      await findAccessibleDashboard(session.user.id, id),
      session.user.id,
    ),
  );
}

export interface DashboardShare {
  id: string;
  canEdit: boolean;
  user: { id: string; nickName: string; login: string } | null;
  group: { id: string; name: string } | null;
}

// Shares of a dashboard, for its owner's share dialog
export async function getDashboardShares(
  id: string,
): Promise<ServerResponse<DashboardShare[]>> {
  return doServerActionWithAuth([], async (session) => {
    await findAccessibleDashboard(session.user.id, id, "owner");
    return getClient().userDashboardShares.findMany({
      where: { dashboardId: id },
      select: {
        id: true,
        canEdit: true,
        user: { select: { id: true, nickName: true, login: true } },
        group: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "asc" },
    });
  });
}

export interface ShareCandidates {
  groups: { id: string; name: string }[];
  users: { id: string; nickName: string; login: string }[];
}

const MAX_CANDIDATE_USERS = 500;

// Who a user may share with: their own groups and those groups' members; a panel admin gets every group
export async function findShareCandidates(
  userId: string,
  admin: boolean,
): Promise<ShareCandidates> {
  const db = getClient();
  const groups = await db.groups.findMany({
    where: admin ? {} : { groupMembers: { some: { userId } } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const users = await db.users.findMany({
    where: {
      id: { not: userId },
      deletedAt: null,
      groupMembers: { some: { groupId: { in: groups.map((g) => g.id) } } },
    },
    select: { id: true, nickName: true, login: true },
    orderBy: { nickName: "asc" },
    take: MAX_CANDIDATE_USERS,
  });
  return { groups, users };
}

export async function getShareCandidates(): Promise<
  ServerResponse<ShareCandidates>
> {
  return doServerActionWithAuth([], (session) =>
    findShareCandidates(session.user.id, session.user.admin),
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
