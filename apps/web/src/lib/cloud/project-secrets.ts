import { decryptHetznerToken, encryptHetznerToken } from "@/lib/hetzner";
import { getList } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import "server-only";
import { createEc2Provider } from "./ec2";
import {
  createLightsailProvider,
  type LightsailCredentials,
} from "./lightsail";
import {
  parseLightsailCredentials,
  serializeLightsailCredentials,
} from "./registry";
import { type AwsProvider, isAwsProvider } from "./types";

// Placeholder the browser gets instead of a secret it must never see
export const MASKED_SECRET = "********";

function tryDecrypt(token: string): string {
  try {
    return decryptHetznerToken(token);
  } catch {
    return "";
  }
}

// Hetzner admins may see their tokens (existing behaviour); AWS secrets never leave the server
export function apiTokensForClient(
  provider: string,
  stored: unknown,
): string[] {
  const tokens = getList<string>(stored);
  if (provider === "hetzner") return tokens.map(tryDecrypt);
  return tokens.map(() => MASKED_SECRET);
}

// The access key ID is not secret and tells admins which key is in use
export function awsAccessKeyIdForClient(
  provider: string,
  stored: unknown,
): string | null {
  if (!isAwsProvider(provider)) return null;
  try {
    return readAwsCredentials(stored).accessKeyId;
  } catch {
    return null;
  }
}

// Server-side only: the result holds the secret key
export function readAwsCredentials(stored: unknown): LightsailCredentials {
  const [token] = getList<string>(stored);
  if (!token) {
    throw new ServerError(
      "No credentials found for the project",
      "CloudCredentialsMissing",
    );
  }
  return parseLightsailCredentials(decryptHetznerToken(token));
}

export function encryptLightsailCredentials(
  credentials: LightsailCredentials,
): string {
  return encryptHetznerToken(serializeLightsailCredentials(credentials));
}

// Fails with a readable error when AWS rejects the key or the region
export async function verifyAwsCredentials(
  provider: AwsProvider,
  credentials: LightsailCredentials,
  region: string,
): Promise<void> {
  const service = provider === "ec2" ? "EC2" : "Lightsail";
  try {
    const adapter =
      provider === "ec2"
        ? createEc2Provider(credentials, region)
        : createLightsailProvider(credentials, region);
    await adapter.verifyCredentials();
  } catch (error) {
    const name = (error as { name?: string })?.name ?? "UnknownError";
    const message = [
      "UnrecognizedClientException",
      "InvalidSignatureException",
      "AuthFailure",
      "InvalidClientTokenId",
      "SignatureDoesNotMatch",
    ].includes(name)
      ? "AWS rejected the access key; check the key ID and secret"
      : name === "AccessDeniedException" || name === "UnauthorizedOperation"
        ? `The access key works but may not use ${service}; attach the ${service} policy`
        : `Could not reach ${service} in ${region} (${name})`;
    throw new ServerError(message, "CloudCredentialsRejected");
  }
}
