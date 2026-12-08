"use server";
import { assertResourceId } from "@/lib/resource-id";

import { doServerActionWithAuth } from "@/lib/actions";
import {
  createProjectInput,
  parseInput,
  updateProjectInput,
} from "@/lib/admin-inputs";
import type { LightsailCredentials } from "@/lib/cloud/lightsail";
import {
  apiTokensForClient,
  awsAccessKeyIdForClient,
  encryptLightsailCredentials,
  verifyAwsCredentials,
} from "@/lib/cloud/project-secrets";
import type { ProjectProvider } from "@/lib/cloud/types";
import { isAwsProvider } from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { encryptHetznerToken } from "@/lib/hetzner";
import {
  type ClientProject,
  CloudProjectWithUsers,
  cloudProjectUsersInclude,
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
