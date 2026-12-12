import type { ApiKeyScope } from "@tmcontrolpanel/shared";
import { z } from "zod";
import { type OAuthClient, getOAuthClient } from "./clients";
import { MAX_LABEL_LENGTH, MAX_STATE_LENGTH } from "./constants";
import { isValidCodeChallenge } from "./pkce";
import { parseRequestedScopes } from "./scopes";

const rawParams = z.object({
  client_id: z.string().max(64).optional(),
  redirect_uri: z.string().max(512).optional(),
  response_type: z.string().optional(),
  scope: z.string().max(4000).optional(),
  state: z.string().optional(),
  code_challenge: z.string().optional(),
  code_challenge_method: z.string().optional(),
  client_context: z.string().optional(),
});

export type RawAuthorizeParams = z.input<typeof rawParams>;

export interface AuthorizeRequest {
  client: OAuthClient;
  redirectUri: string;
  state: string;
  scopes: ApiKeyScope[];
  codeChallenge: string;
  // Client-supplied context such as a Discord server name; untrusted text
  label: string | null;
}

export type AuthorizeResolution =
  // The client or redirect URI cannot be trusted, so the user sees the error and nothing is redirected
  | { type: "error"; message: string }
  // A problem with the request itself; the registered redirect URI receives it
  | {
      type: "redirect";
      redirectUri: string;
      state: string | null;
      error: string;
      description: string;
    }
  | { type: "ok"; request: AuthorizeRequest };

// Validates an authorization request. Identity checks come first and never redirect on failure.
export function resolveAuthorizeRequest(raw: unknown): AuthorizeResolution {
  const parsed = rawParams.safeParse(raw);
  if (!parsed.success) {
    return { type: "error", message: "The authorization request is invalid." };
  }
  const p = parsed.data;

  const client = p.client_id ? getOAuthClient(p.client_id) : null;
  if (!client) {
    return { type: "error", message: "The application is not registered." };
  }
  // Exact string match against the registered list, never a prefix or pattern
  const redirectUri = client.redirectUris.find((uri) => uri === p.redirect_uri);
  if (!redirectUri) {
    return {
      type: "error",
      message: "The redirect address does not match the application.",
    };
  }

  const state = p.state && p.state.length <= MAX_STATE_LENGTH ? p.state : null;
  const fail = (error: string, description: string) =>
    ({
      type: "redirect",
      redirectUri,
      state,
      error,
      description,
    }) as const;

  if (!state) return fail("invalid_request", "A valid state is required");
  if (p.response_type !== "code") {
    return fail("unsupported_response_type", "Only response_type=code works");
  }
  if (
    p.code_challenge_method !== "S256" ||
    !p.code_challenge ||
    !isValidCodeChallenge(p.code_challenge)
  ) {
    return fail(
      "invalid_request",
      "PKCE with code_challenge_method=S256 is required",
    );
  }
  const scopes = parseRequestedScopes(p.scope ?? "");
  if (!scopes) return fail("invalid_scope", "Unknown or missing scope");

  const label = p.client_context?.trim().slice(0, MAX_LABEL_LENGTH) || null;
  return {
    type: "ok",
    request: {
      client,
      redirectUri,
      state,
      scopes,
      codeChallenge: p.code_challenge,
      label,
    },
  };
}

// Where the user returns to; the redirect URI itself was matched exactly, so only the query is added
export function redirectWith(
  redirectUri: string,
  params: Record<string, string | null>,
): string {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    if (value !== null) url.searchParams.set(key, value);
  }
  return url.toString();
}
