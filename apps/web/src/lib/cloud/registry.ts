import { getCloudProject } from "@/lib/hetzner";
import { ServerError } from "@/types/responses";
import "server-only";
import { createCustomProvider } from "./custom";
import { createEc2Provider } from "./ec2";
import { createHetznerProvider } from "./hetzner";
import {
  createLightsailProvider,
  type LightsailCredentials,
} from "./lightsail";
import { type CloudProvider, isCloudProviderKind } from "./types";

// Lightsail credentials are stored as one encrypted JSON entry in apiTokens
export function serializeLightsailCredentials(
  credentials: LightsailCredentials,
): string {
  return JSON.stringify({
    accessKeyId: credentials.accessKeyId,
    secretAccessKey: credentials.secretAccessKey,
  });
}

export function parseLightsailCredentials(value: string): LightsailCredentials {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    parsed = null;
  }
  const creds = parsed as Partial<LightsailCredentials> | null;
  if (
    typeof creds?.accessKeyId !== "string" ||
    typeof creds.secretAccessKey !== "string" ||
    !creds.accessKeyId ||
    !creds.secretAccessKey
  ) {
    throw new ServerError(
      "The stored AWS credentials are invalid",
      "CloudCredentialsInvalid",
    );
  }
  return {
    accessKeyId: creds.accessKeyId,
    secretAccessKey: creds.secretAccessKey,
  };
}

// Builds the adapter for a project; callers must have checked project permissions
export async function getCloudProvider(
  projectId: string,
): Promise<CloudProvider> {
  const project = await getCloudProject(projectId);
  if (!project || project.deletedAt) {
    throw new ServerError("Project not found", "CloudProjectNotFound");
  }

  const provider = project.provider;
  if (!isCloudProviderKind(provider)) {
    throw new ServerError(
      `Unsupported cloud provider: ${provider}`,
      "CloudProviderUnsupported",
    );
  }

  // Own VPS projects hold no cloud credentials
  if (provider === "custom") return createCustomProvider(project.id);

  const [secret] = project.apiTokens as string[];
  if (!secret) {
    throw new ServerError(
      "No credentials found for the project",
      "CloudCredentialsMissing",
    );
  }

  switch (provider) {
    case "hetzner":
      return createHetznerProvider(secret);
    case "lightsail":
    case "ec2": {
      if (!project.region) {
        throw new ServerError(
          "The AWS project has no region",
          "CloudRegionMissing",
        );
      }
      const credentials = parseLightsailCredentials(secret);
      return provider === "ec2"
        ? createEc2Provider(credentials, project.region)
        : createLightsailProvider(credentials, project.region);
    }
  }
}
