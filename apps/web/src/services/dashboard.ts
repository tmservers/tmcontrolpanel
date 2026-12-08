import { doServerActionWithAuth } from "@/lib/actions";
import { getCloudProvider } from "@/lib/cloud/registry";
import {
  isCloudProviderKind,
  type CloudProviderKind,
  type CloudServer,
  type CloudServerStatus,
} from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { accessibleServerIds } from "@/lib/server-access";
import { getErrorMessage } from "@/lib/utils";
import { ServerError, ServerResponse } from "@/types/responses";
import { CloudProjectRole } from "@tmcontrolpanel/db";
import "server-only";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface DashboardCloudServer {
  id: string;
  name: string;
  status: CloudServerStatus;
  type: string;
  location: string;
  ipv4: string | null;
  created: string;
}

export interface DashboardCloudProject {
  id: string;
  name: string;
  provider: CloudProviderKind;
  role: CloudProjectRole;
  servers: DashboardCloudServer[];
  totalServers: number;
  error?: string;
}

export interface DashboardActivity {
  matches: number;
  records: number;
}

export interface DashboardAdminStats {
  users: number;
  servers: number;
  groups: number;
  cloudProjects: number;
  plugins: number;
  activeApiKeys: number;
  recentAuditLogs: {
    id: string;
    action: string;
    targetType: string;
    targetId: string;
    error: string | null;
    createdAt: Date;
    user: { login: string; nickName: string } | null;
  }[];
}

// Servers listed per project; the rest is summed up as a count
const DASHBOARD_SERVER_LIMIT = 25;

// Only the fields the dashboard shows; tags carry credentials and stay behind
function toDashboardServer(server: CloudServer): DashboardCloudServer {
  return {
    id: server.id,
    name: server.name,
    status: server.status,
    type: server.serverType,
    location: server.location,
    ipv4: server.ipv4,
    created: server.createdAt,
  };
}

// Cloud servers of every project the user is a member of, for every provider
export async function getDashboardCloudProjects(): Promise<
  ServerResponse<DashboardCloudProject[]>
> {
  return doServerActionWithAuth([], async (session) => {
    // One failing project (bad credentials, rate limit) must not hide the others
    return Promise.all(
      session.user.projects.map(async (project) => {
        const base = {
          id: project.id,
          name: project.name,
          provider: isCloudProviderKind(project.provider)
            ? project.provider
            : ("hetzner" as const),
          role: project.role,
        };
        try {
          const provider = await getCloudProvider(project.id);
          const servers = await provider.listServers();
          return {
            ...base,
            servers: servers
              .slice(0, DASHBOARD_SERVER_LIMIT)
              .map(toDashboardServer),
            totalServers: servers.length,
          };
        } catch (error) {
          return {
            ...base,
            servers: [],
            totalServers: 0,
            error: getErrorMessage(error),
          };
        }
      }),
    );
  });
}

// Matches and records of the last week on the servers the user can open
export async function getDashboardActivity(): Promise<
  ServerResponse<DashboardActivity>
> {
  return doServerActionWithAuth([], async (session) => {
    const ids = accessibleServerIds(session);
    if (ids && ids.length === 0) {
      return { matches: 0, records: 0 };
    }

    const db = getClient();
    const since = new Date(Date.now() - WEEK_MS);
    const serverId = ids ? { in: ids } : undefined;

    const [matches, records] = await Promise.all([
      // Same rule as the public stats: a match without records never really happened
      db.matches.count({
        where: {
          deletedAt: null,
          createdAt: { gte: since },
          serverId,
          records: { some: { deletedAt: null } },
        },
      }),
      db.records.count({
        where: {
          deletedAt: null,
          createdAt: { gte: since },
          ...(serverId && { serverId }),
        },
      }),
    ]);

    return { matches, records };
  });
}

export async function getDashboardAdminStats(): Promise<
  ServerResponse<DashboardAdminStats>
> {
  return doServerActionWithAuth([], async (session) => {
    if (!session.user.admin) {
      throw new ServerError("Unauthorized", "Unauthorized");
    }

    const db = getClient();
    const now = new Date();

    const [
      users,
      servers,
      groups,
      cloudProjects,
      plugins,
      activeApiKeys,
      recentAuditLogs,
    ] = await Promise.all([
      db.users.count({ where: { deletedAt: null } }),
      db.servers.count({ where: { deletedAt: null } }),
      db.groups.count({ where: { deletedAt: null } }),
      db.cloudProjects.count({ where: { deletedAt: null } }),
      db.plugins.count({ where: { deletedAt: null } }),
      db.apiKeys.count({
        where: {
          deletedAt: null,
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      }),
      db.auditLogs.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 8,
        select: {
          id: true,
          action: true,
          targetType: true,
          targetId: true,
          error: true,
          createdAt: true,
          user: { select: { login: true, nickName: true } },
        },
      }),
    ]);

    return {
      users,
      servers,
      groups,
      cloudProjects,
      plugins,
      activeApiKeys,
      recentAuditLogs,
    };
  });
}
