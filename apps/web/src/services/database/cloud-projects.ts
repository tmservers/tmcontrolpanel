import { doServerActionWithAuth } from "@/lib/actions";
import {
  apiTokensForClient,
  awsAccessKeyIdForClient,
} from "@/lib/cloud/project-secrets";
import { getClient } from "@/lib/dbclient";
import { getList, hasPermissionSync } from "@/lib/utils";
import { PaginationResponse, ServerResponse } from "@/types/responses";
import { PaginationState } from "@tanstack/react-table";
import { Prisma } from "@tmcontrolpanel/db";
import "server-only";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const editCloudProject = Prisma.validator<Prisma.CloudProjectsInclude>()({
  cloudProjectUsers: {
    select: {
      userId: true,
      role: true,
    },
  },
});

export type EditCloudProjects = Prisma.CloudProjectsGetPayload<{
  include: typeof editCloudProject;
}>;

export const cloudProjectUsersInclude =
  Prisma.validator<Prisma.CloudProjectsInclude>()({
    cloudProjectUsers: {
      include: {
        user: {
          select: {
            id: true,
            login: true,
            nickName: true,
          },
        },
      },
    },
    _count: {
      select: {
        cloudProjectUsers: true,
      },
    },
  });

export type CloudProjectWithUsers = Prisma.CloudProjectsGetPayload<{
  include: typeof cloudProjectUsersInclude;
}>;

// What the browser gets: Hetzner tokens for admins, never the AWS secret
export type ClientProject = Omit<CloudProjectWithUsers, "apiTokens"> & {
  apiTokens: string[];
  awsAccessKeyId: string | null;
};

export async function getCloudProjectsPaginated(
  pagination: PaginationState,
  sorting: { field: string; order: "asc" | "desc" },
  filter?: string,
): Promise<ServerResponse<PaginationResponse<ClientProject>>> {
  return doServerActionWithAuth(
    ["hetzner:view", "hetzner:create", "hetzner::moderator", "hetzner::admin"],
    async (session) => {
      const db = getClient();

      const where: Prisma.CloudProjectsWhereInput = {
        deletedAt: null,
        ...(filter && {
          OR: [{ name: { contains: filter } }],
        }),
      };

      if (
        !session.user.admin &&
        !session.user.permissions.includes("hetzner:view")
      ) {
        const userProjects = session.user.projects.map((p) => p.id);

        if (userProjects.length === 0) {
          return {
            totalCount: 0,
            data: [],
          };
        }

        where.id = { in: userProjects };
      }

      const totalCount = await db.cloudProjects.count({
        where,
      });

      const projects = await db.cloudProjects.findMany({
        where,
        include: cloudProjectUsersInclude,
        orderBy: { [sorting.field]: sorting.order },
        skip: pagination.pageIndex * pagination.pageSize,
        take: pagination.pageSize,
      });

      return {
        totalCount,
        data: projects.map((project) => {
          const isAdmin = hasPermissionSync(
            session,
            ["hetzner:edit", "hetzner:id:admin"],
            project.id,
          );
          return {
            ...project,
            // An unreadable Hetzner token shows up empty, so it has to be entered again
            apiTokens: isAdmin
              ? apiTokensForClient(project.provider, project.apiTokens)
              : Array.from({ length: getList(project.apiTokens).length }, () =>
                  crypto.randomUUID(),
                ),
            awsAccessKeyId: isAdmin
              ? awsAccessKeyIdForClient(project.provider, project.apiTokens)
              : null,
          };
        }),
      };
    },
  );
}
