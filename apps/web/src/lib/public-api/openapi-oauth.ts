import type { ZodOpenApiPathsObject } from "zod-openapi";
import { z } from "zod/v4";

export const OAUTH_TAG = "OAuth";

const OAuthErrorSchema = z
  .object({
    error: z.enum([
      "invalid_request",
      "invalid_client",
      "invalid_grant",
      "invalid_scope",
      "unauthorized_client",
      "unsupported_grant_type",
      "temporarily_unavailable",
      "server_error",
    ]),
    error_description: z.string().optional(),
  })
  .meta({ id: "OAuthError" });

const TokenRequestSchema = z
  .object({
    grant_type: z.enum(["authorization_code", "refresh_token"]),
    client_id: z.string().meta({ example: "discord-bot" }),
    code: z
      .string()
      .optional()
      .meta({ description: "authorization_code only" }),
    redirect_uri: z
      .string()
      .optional()
      .meta({ description: "authorization_code only; must match the request" }),
    code_verifier: z
      .string()
      .optional()
      .meta({ description: "authorization_code only; the PKCE verifier" }),
    refresh_token: z
      .string()
      .optional()
      .meta({ description: "refresh_token only" }),
  })
  .meta({ id: "OAuthTokenRequest" });

const TokenResponseSchema = z
  .object({
    access_token: z.string(),
    token_type: z.literal("Bearer"),
    expires_in: z.int().meta({ example: 3600 }),
    refresh_token: z.string(),
    scope: z.string().meta({
      description: "Space-separated scopes the user granted",
      example: "server:read players:read",
    }),
  })
  .meta({ id: "OAuthTokenResponse" });

const RevokeRequestSchema = z
  .object({ token: z.string(), client_id: z.string() })
  .meta({ id: "OAuthRevokeRequest" });

const MetadataSchema = z
  .object({
    issuer: z.string(),
    authorization_endpoint: z.string(),
    token_endpoint: z.string(),
    revocation_endpoint: z.string(),
    response_types_supported: z.array(z.string()),
    grant_types_supported: z.array(z.string()),
    code_challenge_methods_supported: z.array(z.string()),
    token_endpoint_auth_methods_supported: z.array(z.string()),
    revocation_endpoint_auth_methods_supported: z.array(z.string()),
    scopes_supported: z.array(z.string()),
  })
  .meta({ id: "OAuthMetadata" });

const form = (schema: z.ZodType) => ({
  required: true,
  content: { "application/x-www-form-urlencoded": { schema } },
});

const oauthError = (description: string) => ({
  description,
  content: { "application/json": { schema: OAuthErrorSchema } },
});

const base = {
  tags: [OAUTH_TAG],
  // These sit outside /api/v1 and use no API key
  security: [],
  // Relative to the document; the route turns it into an absolute URL
  servers: [{ url: "/" }],
};

// OAuth 2 authorization code flow with PKCE, which lives outside /api/v1
export const oauthPaths: ZodOpenApiPathsObject = {
  "/oauth/authorize": {
    get: {
      ...base,
      operationId: "oauthAuthorize",
      summary: "Show the consent screen",
      description:
        "Send the user's browser here. Signed-out users log in first and return; the user may narrow the scopes and limit the token to servers and groups. On approval or refusal the browser is redirected to `redirect_uri` with `code` (or `error`) and the `state` you sent. Invalid `client_id` or `redirect_uri` show an error page instead of redirecting.",
      requestParams: {
        query: z.object({
          response_type: z.literal("code"),
          client_id: z.string().meta({ example: "discord-bot" }),
          redirect_uri: z.string().meta({
            description: "Exactly the URI registered for the client",
          }),
          scope: z.string().meta({
            description: "Space-separated scopes, see `scopes_supported`",
            example: "server:read players:read",
          }),
          state: z.string().meta({
            description: "Required; returned unchanged to prevent CSRF",
          }),
          code_challenge: z.string().meta({
            description: "base64url SHA-256 of the code_verifier",
          }),
          code_challenge_method: z.literal("S256"),
          client_context: z.string().max(191).optional().meta({
            description:
              "Shown to the user as plain text and kept as the grant's label",
          }),
        }),
      },
      responses: {
        "200": { description: "The HTML consent screen" },
        "302": {
          description:
            "Redirect to `redirect_uri` with `code` and `state`, or `error`, `error_description` and `state`",
        },
      },
    },
  },
  "/oauth/token": {
    post: {
      ...base,
      operationId: "oauthToken",
      summary: "Exchange a code or refresh a token",
      description:
        "Form-encoded. `authorization_code` needs `client_id`, `redirect_uri`, `code` and `code_verifier`; codes last 5 minutes and work once. `refresh_token` needs `client_id` and `refresh_token` and cannot change the scope. Access tokens last 1 hour, refresh tokens 60 days; a refresh token rotates on every use and presenting a used one revokes the grant. Rate limited per client IP.",
      requestBody: form(TokenRequestSchema),
      responses: {
        "200": {
          description: "Tokens; use `access_token` as a bearer token",
          content: {
            "application/json": {
              schema: TokenResponseSchema,
              example: {
                access_token: "tmcp_…",
                token_type: "Bearer",
                expires_in: 3600,
                refresh_token: "tmcr_…",
                scope: "server:read players:read",
              },
            },
          },
        },
        "400": oauthError("RFC 6749 error, for example `invalid_grant`"),
        "429": oauthError("Rate limited; see the Retry-After header"),
      },
    },
  },
  "/oauth/revoke": {
    post: {
      ...base,
      operationId: "oauthRevoke",
      summary: "Revoke a grant",
      description:
        "Form-encoded. Revokes the whole grant of an access or refresh token that belongs to `client_id`.",
      requestBody: form(RevokeRequestSchema),
      responses: {
        "200": {
          description: "Revoked",
          content: { "application/json": { schema: z.object({}) } },
        },
        "400": oauthError("RFC 6749 error"),
        "429": oauthError("Rate limited; see the Retry-After header"),
      },
    },
  },
  "/.well-known/oauth-authorization-server": {
    get: {
      ...base,
      operationId: "oauthMetadata",
      summary: "Authorization server metadata",
      description:
        "RFC 8414 document. Answers 404 when the panel has no registered OAuth client. May be cached for 60 seconds.",
      responses: {
        "200": {
          description: "Server metadata",
          content: { "application/json": { schema: MetadataSchema } },
        },
        "404": oauthError("The panel offers no OAuth"),
      },
    },
  },
};
