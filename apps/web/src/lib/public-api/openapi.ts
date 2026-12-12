import {
  API_KEY_SCOPE_DESCRIPTIONS,
  API_KEY_SCOPES,
  API_KEY_TOKEN_PREFIX,
} from "@tmcontrolpanel/shared";
import {
  ApiErrorSchema,
  PUBLIC_API_VERSION,
  publicApiEndpoints,
  type ApiEndpoint,
} from "@tmcontrolpanel/shared/public-api";
import {
  createDocument,
  type ZodOpenApiOperationObject,
  type ZodOpenApiPathsObject,
  type ZodOpenApiResponsesObject,
} from "zod-openapi";
import { exampleFor } from "./openapi-examples";
import { OAUTH_TAG, oauthPaths } from "./openapi-oauth";

const error = (description: string, code: string, message: string) => ({
  description,
  content: {
    "application/json": {
      schema: ApiErrorSchema,
      example: { error: { code, message } },
    },
  },
});

// What each tag covers; the OpenAPI test fails when a tag has no entry
export const TAG_DESCRIPTIONS: Record<string, string> = {
  Meta: "Discovery without a key: panel version, API version, scopes and OAuth.",
  Servers: "The servers a key reaches.",
  Account: "The user a personal or OAuth token acts as.",
  Players: "Connected players, kicks, bans, spectators and fake players.",
  Bans: "The dedicated server's ban list.",
  Blacklist: "The server's blacklist and its files.",
  Guestlist: "The server's guest list and its files.",
  Maps: "The map list, map files and adding maps.",
  Jukebox: "Queued maps.",
  Game: "Current game state, scripts, round control and match settings.",
  "Match settings": "Loading and saving match settings files and playlists.",
  Points: "Manual player and team points.",
  Chat: "Live chat and server commands.",
  Commands: "Raw dedicated server commands.",
  Settings: "Server settings.",
  Plugins: "Panel plugins on a server.",
  "Server script plugin": "The Trackmania script plugin of a server.",
  Files: "The server's file manager.",
  Matches: "Recorded matches.",
  "Audit logs": "Who changed what, per server or across the keys' reach.",
  Live: "Tickets for the live WebSocket.",
  Status: "Server status and the public status page.",
  Watchdog: "Health watchdog, its events and acknowledging an incident.",
  Controller: "PyPlanet, EvoSC, MiniControl and ManiaControl next to a server.",
  Cloud: "Cloud projects and machines (personal tokens only).",
  Records: "Map records and personal bests.",
  "Trackmania Exchange": "Cached search on Trackmania Exchange.",
  "Scheduled tasks": "Recurring and one-off server tasks.",
  Snapshots: "Saved server setups.",
  Webhooks: "Outbound webhooks of servers and groups.",
  Groups: "Groups and the servers in them.",
  "Group members": "Roles within a group.",
  "Server members": "Direct roles on a server.",
  "Group bans": "Bans shared by every server of a group.",
  "Panel users": "Panel accounts and their permissions (personal tokens only).",
  [OAUTH_TAG]:
    "OAuth 2 authorization code flow with PKCE. These endpoints live outside /api/v1, at the root of the panel, and take no API key.",
};

// One example per tag: the first endpoint with a response and the first with a body
function examplesByEndpoint(endpoints: readonly ApiEndpoint[]) {
  const response = new Set<string>();
  const request = new Set<string>();
  const seenResponse = new Set<string>();
  const seenRequest = new Set<string>();
  for (const e of endpoints) {
    if (e.response && !seenResponse.has(e.tag)) {
      seenResponse.add(e.tag);
      response.add(e.id);
    }
    if (
      e.body &&
      !seenRequest.has(e.tag) &&
      e.body.safeParse(exampleFor(e.body)).success
    ) {
      seenRequest.add(e.tag);
      request.add(e.id);
    }
  }
  return { response, request };
}

const exampled = examplesByEndpoint(publicApiEndpoints);

function responses(endpoint: ApiEndpoint): ZodOpenApiResponsesObject {
  const result: ZodOpenApiResponsesObject = {
    [String(endpoint.status)]: endpoint.response
      ? {
          description: "Success",
          content: {
            "application/json": {
              schema: endpoint.response,
              ...(exampled.response.has(endpoint.id) && {
                example: exampleFor(endpoint.response),
              }),
            },
          },
        }
      : { description: "Success, no content" },
  };
  if (endpoint.params || endpoint.query || endpoint.body) {
    result["400"] = error(
      "Invalid request; `issues` lists each problem",
      "ValidationError",
      "query.limit: Too big",
    );
  }
  if (endpoint.auth !== "none") {
    result["401"] = error(
      "Missing, unknown, revoked or expired API key",
      "InvalidApiKey",
      "Invalid API key",
    );
    result["403"] = error(
      "The key lacks the scope, or cannot reach this server",
      "MissingScope",
      endpoint.scope
        ? `This key lacks the ${endpoint.scope} scope`
        : "This key cannot reach this resource",
    );
    if (endpoint.method !== "get") {
      result["409"] = error(
        "The request conflicts with the current state, for example a last admin, a duplicate or a busy snapshot",
        "AlreadyMember",
        "The user is already a member",
      );
    }
    result["500"] = error(
      "Unexpected failure",
      "Error",
      "Internal server error",
    );
    if (endpoint.path.startsWith("/servers/")) {
      result["503"] = error(
        "The dedicated server is not connected, or the file manager cannot be reached",
        "ServerNotConnected",
        "The server is not connected",
      );
    }
  }
  if (endpoint.params) {
    result["404"] = error("Not found", "NotFound", "Not found");
  }
  result["429"] = error(
    "Rate limited; see the Retry-After header",
    "RateLimited",
    "Too many requests",
  );
  return result;
}

function operation(endpoint: ApiEndpoint): ZodOpenApiOperationObject {
  const open = endpoint.auth === "none";
  const scope = open
    ? "No API key needed."
    : endpoint.scope
      ? `Requires the \`${endpoint.scope}\` scope.`
      : "Any valid key.";
  return {
    operationId: endpoint.id,
    tags: [endpoint.tag],
    summary: endpoint.summary,
    description: [endpoint.description, scope].filter(Boolean).join("\n\n"),
    "x-required-scope": endpoint.scope ?? undefined,
    // An empty list overrides the document-wide bearer requirement
    ...(open && { security: [] }),
    // zod-openapi rejects keys that are present but undefined
    requestParams: {
      ...(endpoint.params && { path: endpoint.params }),
      ...(endpoint.query && { query: endpoint.query }),
    },
    requestBody: endpoint.body
      ? {
          // A body whose fields all have defaults may be left out
          required: !endpoint.body.safeParse({}).success,
          content: {
            "application/json": {
              schema: endpoint.body,
              ...(exampled.request.has(endpoint.id) && {
                example: exampleFor(endpoint.body),
              }),
            },
          },
        }
      : undefined,
    responses: responses(endpoint),
  };
}

// The OpenAPI document for /api/v1, generated from the shared contract
export function buildOpenApiDocument(serverUrl = "/api/v1") {
  const paths: ZodOpenApiPathsObject = {};
  for (const endpoint of publicApiEndpoints) {
    paths[endpoint.path] = {
      ...paths[endpoint.path],
      [endpoint.method]: operation(endpoint),
    };
  }
  Object.assign(paths, oauthPaths);

  const scopes = API_KEY_SCOPES.map(
    (scope) => `- \`${scope}\`: ${API_KEY_SCOPE_DESCRIPTIONS[scope]}`,
  ).join("\n");

  return createDocument({
    openapi: "3.1.0",
    info: {
      title: "TMControlPanel API",
      version: PUBLIC_API_VERSION,
      description: [
        "Server and group admins create API keys in the panel. A server key reaches one server; a group key reaches every server currently in its group.",
        `Send the key as \`Authorization: Bearer ${API_KEY_TOKEN_PREFIX}…\`.`,
        "A personal or OAuth user token acts as its user instead, with the user's live roles, narrowed to the scopes and the servers and groups chosen when it was created. Endpoints that mention user tokens only accept those. Integrations obtain user tokens with the OAuth flow under the OAuth tag.",
        "Every operation lists its scope in `x-required-scope`; an operation without it accepts any valid key. Errors share one JSON shape, see the Error schema.",
        `Scopes:\n\n${scopes}`,
      ].join("\n\n"),
    },
    servers: [{ url: serverUrl }],
    tags: [
      ...new Set([...publicApiEndpoints.map((e) => e.tag), OAUTH_TAG]),
    ].map((name) => ({ name, description: TAG_DESCRIPTIONS[name] })),
    security: [{ apiKey: [] }],
    components: {
      securitySchemes: {
        apiKey: {
          type: "http",
          scheme: "bearer",
          description: "An API key created in the panel",
        },
      },
    },
    paths,
  });
}
