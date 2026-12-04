import { doServerActionWithAuth } from "@/lib/actions";
import { getClient } from "@/lib/dbclient";
import { HotkeySettings, readHotkeySettings } from "@/lib/hotkeys";
import { ServerResponse } from "@/types/responses";
import "server-only";

export type AccountDeletionServer = {
  id: string;
  name: string;
  // Group the admin role comes from, null for a direct server role
  groupName: string | null;
  // Other users who can still manage it, besides panel admins
  otherAdmins: number;
};

export type AccountDeletionProject = {
  id: string;
  name: string;
  otherAdmins: number;
};

export type AccountDeletionImpact = {
  servers: AccountDeletionServer[];
  projects: AccountDeletionProject[];
  apiKeys: number;
  // The only panel admin can't delete their account
  lastAdmin: boolean;
};

const activeUser = { deletedAt: null, authenticated: true } as const;

// What the signed-in user still manages, shown before they delete their account
export async function getAccountDeletionImpact(): Promise<
  ServerResponse<AccountDeletionImpact>
> {
  return doServerActionWithAuth([], async (session) => {
    const db = getClient();
    const userId = session.user.id;

    const [user, userServers, groupMembers, projectUsers, apiKeys] =
      await Promise.all([
        db.users.findUniqueOrThrow({
          where: { id: userId },
          select: { admin: true },
        }),
        db.userServers.findMany({
          where: { userId, role: "Admin", server: { deletedAt: null } },
          select: { server: { select: { id: true, name: true } } },
        }),
        db.groupMember.findMany({
          where: { userId, role: "Admin", group: { deletedAt: null } },
          select: {
            group: {
              select: {
                name: true,
                groupServers: {
                  where: { server: { deletedAt: null } },
                  select: { server: { select: { id: true, name: true } } },
                },
              },
            },
          },
        }),
        db.hetznerProjectUser.findMany({
          where: { userId, role: "Admin", project: { deletedAt: null } },
          select: { project: { select: { id: true, name: true } } },
        }),
        db.apiKeys.count({
          where: { createdById: userId, deletedAt: null, revokedAt: null },
        }),
      ]);

    // A direct role wins over a group role for the label
    const servers = new Map<
      string,
      Omit<AccountDeletionServer, "otherAdmins">
    >();
    for (const { server } of userServers) {
      servers.set(server.id, { ...server, groupName: null });
    }
    for (const { group } of groupMembers) {
      for (const { server } of group.groupServers) {
        if (!servers.has(server.id)) {
          servers.set(server.id, { ...server, groupName: group.name });
        }
      }
    }

    const serverList = await Promise.all(
      [...servers.values()].map(async (server) => ({
        ...server,
        otherAdmins: await db.users.count({
          where: {
            ...activeUser,
            id: { not: userId },
            OR: [
              { userServers: { some: { serverId: server.id, role: "Admin" } } },
              {
                groupMembers: {
                  some: {
                    role: "Admin",
                    group: {
                      deletedAt: null,
                      groupServers: { some: { serverId: server.id } },
                    },
                  },
                },
              },
            ],
          },
        }),
      })),
    );

    const projects = await Promise.all(
      projectUsers.map(async ({ project }) => ({
        ...project,
        otherAdmins: await db.hetznerProjectUser.count({
          where: {
            projectId: project.id,
            role: "Admin",
            userId: { not: userId },
            user: activeUser,
          },
        }),
      })),
    );

    const lastAdmin =
      user.admin &&
      (await db.users.count({
        where: { ...activeUser, admin: true, id: { not: userId } },
      })) === 0;

    return {
      servers: serverList.sort((a, b) => a.name.localeCompare(b.name)),
      projects: projects.sort((a, b) => a.name.localeCompare(b.name)),
      apiKeys,
      lastAdmin,
    };
  });
}

// Keyboard shortcut settings of the signed-in user
export async function getHotkeySettings(): Promise<
  ServerResponse<HotkeySettings>
> {
  return doServerActionWithAuth([], async (session) => {
    const user = await getClient().users.findUnique({
      where: { id: session.user.id },
      select: { hotkeys: true },
    });
    return readHotkeySettings(user?.hotkeys);
  });
}
