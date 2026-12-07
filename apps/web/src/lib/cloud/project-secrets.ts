import { decryptHetznerToken, encryptHetznerToken } from "@/lib/hetzner";
import { getList } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import "server-only";
import {
  createLightsailProvider,
  type LightsailCredentials,
} from "./lightsail";
import {
  parseLightsailCredentials,
  serializeLightsailCredentials,
} from "./registry";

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
  if (provider !== "lightsail") return null;
  const [token] = getList<string>(stored);
  if (!token) return null;
  try {
    return parseLightsailCredentials(decryptHetznerToken(token)).accessKeyId;
  } catch {
    return null;
  }
}

export function encryptLightsailCredentials(
  credentials: LightsailCredentials,
): string {
  return encryptHetznerToken(serializeLightsailCredentials(credentials));
}

// Fails with a readable error when AWS rejects the key or the region
export async function verifyLightsailCredentials(
  credentials: LightsailCredentials,
  region: string,
): Promise<void> {
  try {
    await createLightsailProvider(credentials, region).verifyCredentials();
  } catch (error) {
    const name = (error as { name?: string })?.name ?? "UnknownError";
    const message =
      name === "UnrecognizedClientException" ||
      name === "InvalidSignatureException"
        ? "AWS rejected the access key; check the key ID and secret"
        : name === "AccessDeniedException"
          ? "The access key works but may not use Lightsail; attach the Lightsail policy"
          : `Could not reach Lightsail in ${region} (${name})`;
    throw new ServerError(message, "CloudCredentialsRejected");
  }
}
