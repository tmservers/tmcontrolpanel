"use server";
import { assertResourceId } from "@/lib/resource-id";

import { doServerActionWithAuth } from "@/lib/actions";
import {
  createProjectInput,
  type DuplicateProjectInput,
  duplicateProjectInput,
  parseInput,
  updateProjectInput,
} from "@/lib/admin-inputs";
import type { LightsailCredentials } from "@/lib/cloud/lightsail";
import { ACTIVE_MATCH_EVENT_STATUSES } from "@/lib/cloud/match-events";
import {
  apiTokensForClient,
  awsAccessKeyIdForClient,
  encryptLightsailCredentials,
  readAwsCredentials,
  verifyAwsCredentials,
} from "@/lib/cloud/project-secrets";
import type { ProjectProvider } from "@/lib/cloud/types";
import { isAwsProvider } from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { encryptHetznerToken } from "@/lib/hetzner";
import { getList, hasPermissionSync } from "@/lib/utils";
import { routePermissions } from "@/routes";
import {
  type ClientProject,
  cloudProjectUsersInclude,
  CloudProjectWithUsers,
} from "@/services/database/cloud-projects";
import type { ServerResponse } from "@/types/responses";
import { ServerError } from "@/types/responses";
import { withAudit } from "./server-only/audit-logs";

export async function createCloudProject(
  cloudProject: ProjectInput & {
    provider?: ProjectProvider;
    region?: string;
  },
): Promise<ServerResponse<ClientProject>> {
  return doServerActionWithAuth(["hetzner:create"], async (session) => {
    const input = parseInput(createProjectInput, cloudProject);
    if (isAwsProvider(input.provider)) {
      await verifyAwsCredentials(
        input.provider,
        input.awsCredentials!,
        input.region!,
      );
    }
    const newProject = await withAudit(
      (tx) =>
        tx.cloudProjects.create({
          data: {
            name: input.name,
            provider: input.provider,
            region: input.region ?? null,
            apiTokens: isAwsProvider(input.provider)
              ? [encryptLightsailCredentials(input.awsCredentials!)]
              : input.provider === "custom"
                ? []
                : (input.apiTokens ?? []).map((token) =>
                    encryptHetznerToken(token),
                  ),
            cloudProjectUsers: {
              create: (input.cloudProjectUsers ?? []).map((hpu) => ({
                role: hpu.role,
                userId: hpu.userId,
              })),
            },
          },
          include: cloudProjectUsersInclude,
        }),
      (newProject) => [
        session.user.id,
        newProject.id,
        "hetzner.project.create",
        auditDetails(input),
      ],
    );

    return toClientProject(newProject);
  });
}

// Copies a project's credentials and members; the key itself never passes through the browser
export async function duplicateCloudProject(
  projectId: string,
  copy: DuplicateProjectInput,
): Promise<ServerResponse<ClientProject>> {
  assertResourceId(projectId);
  return doServerActionWithAuth(["hetzner:create"], async (session) => {
    // Reusing a key takes the same rights as managing it on the source project
    if (
      !hasPermissionSync(session, routePermissions.admin.cloud.edit, projectId)
    ) {
      throw new ServerError("Unauthorized", "Unauthorized");
    }
    const input = parseInput(duplicateProjectInput, copy);
    const source = await getClient().cloudProjects.findUnique({
      where: { id: projectId, deletedAt: null },
      include: { cloudProjectUsers: { select: { userId: true, role: true } } },
    });
    if (!source) {
      throw new ServerError("Project not found", "CloudProjectNotFound");
    }

    let { provider, region } = source;
    if (isAwsProvider(provider)) {
      const target = input.provider ?? provider;
      region = input.region ?? region;
      // The key's IAM policy may cover only one of the two services
      await verifyAwsCredentials(
        target,
        readAwsCredentials(source.apiTokens),
        region ?? "",
      );
      provider = target;
    } else if (input.provider) {
      throw new ServerError(
        "Only AWS projects can switch provider",
        "CloudProviderInvalid",
      );
    }

    const newProject = await withAudit(
      (tx) =>
        tx.cloudProjects.create({
          data: {
            name: input.name,
            provider,
            region,
            apiTokens: getList<string>(source.apiTokens),
            cloudProjectUsers: { create: source.cloudProjectUsers },
          },
          include: cloudProjectUsersInclude,
        }),
      (newProject) => [
        session.user.id,
        newProject.id,
        "hetzner.project.duplicate",
        { name: input.name, provider, region, sourceProjectId: projectId },
      ],
    );

    return toClientProject(newProject);
  });
}

export async function updateCloudProject(
  hetznerProjectId: string,
  cloudProject: Partial<ProjectInput>,
): Promise<ServerResponse<ClientProject>> {
  assertResourceId(hetznerProjectId);
  return doServerActionWithAuth(
    ["hetzner:edit", `hetzner:${hetznerProjectId}:admin`],
    async (session) => {
      const input = parseInput(updateProjectInput, cloudProject);
      const existing = await getClient().cloudProjects.findUnique({
        where: { id: hetznerProjectId, deletedAt: null },
        select: { provider: true, region: true },
      });
      if (!existing) {
        throw new ServerError("Project not found", "CloudProjectNotFound");
      }
      const tokens = updatedTokens(existing.provider, input);
      if (input.awsCredentials && isAwsProvider(existing.provider)) {
        await verifyAwsCredentials(
          existing.provider,
          input.awsCredentials,
          existing.region ?? "",
        );
      }

      const updatedCloudProject = await withAudit(
        (tx) =>
          tx.cloudProjects.update({
            where: {
              id: hetznerProjectId,
              deletedAt: null,
            },
            data: {
              name: input.name,
              // Credentials and members are only replaced when the caller sends them
              ...(tokens && { apiTokens: tokens }),
              ...(input.cloudProjectUsers && {
                cloudProjectUsers: {
                  deleteMany: {},
                  create: input.cloudProjectUsers.map((hpu) => ({
                    role: hpu.role,
                    userId: hpu.userId,
                  })),
                },
              }),
            },
            include: cloudProjectUsersInclude,
          }),
        () => [
          session.user.id,
          hetznerProjectId,
          "hetzner.project.edit",
          auditDetails(input),
        ],
      );

      return toClientProject(updatedCloudProject);
    },
  );
}

export async function deleteCloudProject(
  hetznerProjectId: string,
): Promise<ServerResponse> {
  assertResourceId(hetznerProjectId);
  return doServerActionWithAuth(
    ["hetzner:delete", `hetzner:${hetznerProjectId}:admin`],
    async (session) => {
      // Without the project's key the panel could no longer delete their machines
      const events = await getClient().matchEvents.count({
        where: {
          projectId: hetznerProjectId,
          status: { in: [...ACTIVE_MATCH_EVENT_STATUSES] },
        },
      });
      if (events > 0) {
        throw new ServerError(
          "Cancel or end the project's match events first",
          "MatchEventsActive",
        );
      }
      await withAudit(
        (tx) =>
          tx.cloudProjects.update({
            where: {
              id: hetznerProjectId,
            },
            data: { deletedAt: new Date() },
          }),
        () => [session.user.id, hetznerProjectId, "hetzner.project.delete"],
      );
    },
  );
}

type ProjectInput = {
  name: string;
  apiTokens?: string[];
  awsCredentials?: LightsailCredentials;
  cloudProjectUsers?: { userId: string; role: string }[];
};

function toClientProject(project: CloudProjectWithUsers): ClientProject {
  return {
    ...project,
    apiTokens: apiTokensForClient(project.provider, project.apiTokens),
    awsAccessKeyId: awsAccessKeyIdForClient(
      project.provider,
      project.apiTokens,
    ),
  };
}

// Encrypted credentials to store, or undefined to keep the current ones
function updatedTokens(
  provider: string,
  input: { apiTokens?: string[]; awsCredentials?: LightsailCredentials },
): string[] | undefined {
  if (isAwsProvider(provider)) {
    if (input.apiTokens) {
      throw new ServerError(
        "AWS projects use AWS credentials",
        "CloudCredentialsInvalid",
      );
    }
    return input.awsCredentials
      ? [encryptLightsailCredentials(input.awsCredentials)]
      : undefined;
  }
  if (provider === "custom") {
    if (input.apiTokens?.length || input.awsCredentials) {
      throw new ServerError(
        "Own VPS projects have no cloud credentials",
        "CloudCredentialsInvalid",
      );
    }
    return undefined;
  }
  if (input.awsCredentials) {
    throw new ServerError(
      "AWS credentials are for AWS projects",
      "CloudCredentialsInvalid",
    );
  }
  return input.apiTokens?.map((token) => encryptHetznerToken(token));
}

// Credentials never go into the audit log
function auditDetails(input: {
  name?: string;
  provider?: string;
  region?: string;
  apiTokens?: string[];
  awsCredentials?: LightsailCredentials;
  cloudProjectUsers?: { userId: string; role: string }[];
}) {
  return {
    name: input.name,
    provider: input.provider,
    region: input.region,
    apiTokens: input.apiTokens
      ? `${input.apiTokens.length} token(s)`
      : undefined,
    awsCredentials: input.awsCredentials
      ? `access key ${input.awsCredentials.accessKeyId}`
      : undefined,
    cloudProjectUsers: input.cloudProjectUsers,
  };
}
