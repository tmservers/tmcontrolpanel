// Operations a public API key can be limited to; the web UI and the v1 routes share this list
export const API_KEY_SCOPES = [
  "server:read",
  "players:read",
  "players:write",
  "maps:read",
  "maps:write",
  "jukebox:read",
  "jukebox:write",
  "game:read",
  "game:write",
  "chat:read",
  "chat:write",
  "commands:write",
  "settings:read",
  "settings:write",
  "plugins:read",
  "plugins:write",
  "files:read",
  "files:write",
  "matches:read",
  // Map leaderboards, personal bests and player profiles (#412)
  "records:read",
  // Audit trail of the key's servers, secrets redacted
  "audit:read",
  // Live WebSocket tickets; the players channel also needs players:read
  "live:read",
  // Status, health watchdog and status page (#406)
  "status:read",
  "watchdog:read",
  "watchdog:write",
  // Scheduled tasks and configuration snapshots
  "tasks:read",
  "tasks:write",
  "snapshots:read",
  "snapshots:write",
  // Webhook targets of the key's server or group, e.g. for bot event feeds
  "webhooks:read",
  "webhooks:write",
  // Server controller status, logs and lifecycle
  "controllers:read",
  "controllers:write",
  // Cloud projects and machines; personal tokens only
  "cloud:read",
  "cloud:power",
  // Groups, their servers and members; group keys reach their own group only
  "groups:read",
  "groups:write",
  "members:read",
  "members:write",
  // Shared (group) ban lists
  "bans:read",
  "bans:write",
  // Panel user and permission management; personal tokens of panel admins only
  "admin:users",
] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const API_KEY_SCOPE_DESCRIPTIONS: Record<ApiKeyScope, string> = {
  "server:read": "Server info",
  "players:read": "Connected players, bans, blacklist and guestlist",
  "players:write": "Kick, ban, spectate, blacklist, guestlist and fake players",
  "maps:read":
    "Map list, current map and map files; Trackmania Exchange search",
  "maps:write": "Add, remove and reorder maps, also from Trackmania Exchange",
  "jukebox:read": "Jukebox contents",
  "jukebox:write": "Queue, remove, reorder and clear jukebox maps",
  "game:read": "Game mode script, its settings and opponent visibility",
  "game:write":
    "Restart, skip and pause; game mode, settings, points and script events",
  "chat:read": "Chat history and, for moderators, the searchable chat log",
  "chat:write": "Send chat messages",
  "commands:write":
    "Execute built-in and plugin chat commands as the key's creator",
  "settings:read": "Server settings and the join link, passwords included",
  "settings:write": "Change server settings, passwords included",
  "plugins:read": "Installed plugins and their settings, without secrets",
  "plugins:write":
    "Install, configure, update and remove plugins; the dedicated server's script plugin",
  "files:read": "Read files on the dedicated server, configs included",
  "files:write":
    "Create, change, move and delete files on the dedicated server",
  "matches:read": "Recorded matches",
  "records:read": "Map records, personal bests and player profiles",
  "audit:read": "Audit log entries you can see in the panel, secrets redacted",
  "live:read": "Live WebSocket tickets for chat, map, match and server events",
  "status:read":
    "Online state, player counts, current map and status page settings",
  "watchdog:read": "Health watchdog settings and recent watchdog events",
  "watchdog:write": "Change the health watchdog settings",
  "tasks:read": "Scheduled tasks with their next run and last result",
  "tasks:write":
    "Create, change, enable, disable, delete and run scheduled tasks",
  "snapshots:read":
    "Configuration snapshots and comparisons, without passwords or secrets",
  "snapshots:write":
    "Take snapshots; restore them or clone them onto other servers the key reaches",
  "webhooks:read": "Webhooks and their events, with masked URLs",
  "webhooks:write": "Create, change, test and delete webhooks",
  "controllers:read": "Server controller type, version, state and logs",
  "controllers:write": "Start, stop, restart and update the server controller",
  "cloud:read":
    "Cloud projects you are a member of and their machines, without provider credentials",
  "cloud:power": "Start, stop and reboot cloud machines",
  "groups:read": "Groups you belong to or administer, with their servers",
  "groups:write":
    "Create, rename and delete groups; add and remove their servers",
  "members:read": "Members and roles of groups and servers you administer",
  "members:write":
    "Add, remove and change the role of group and server members",
  "bans:read": "Shared ban lists of groups you moderate or administer",
  "bans:write":
    "Add and remove shared bans of groups you moderate or administer",
  "admin:users":
    "List panel users and change their permissions or remove them; only works for panel user managers",
};

// Account-level scopes: server and group keys have no cloud projects, so they cannot carry these
export const USER_TOKEN_ONLY_SCOPES: readonly ApiKeyScope[] = [
  "cloud:read",
  "cloud:power",
  "admin:users",
];

export type ApiKeyType = "server" | "group" | "user";

// The one rule for which key types may carry which scope; UI, creation and OAuth all use it
export function scopesForKeyType(type: ApiKeyType): ApiKeyScope[] {
  return type === "user"
    ? [...API_KEY_SCOPES]
    : API_KEY_SCOPES.filter((scope) => !USER_TOKEN_ONLY_SCOPES.includes(scope));
}

export function keyTypeCanCarryScope(
  type: ApiKeyType,
  scope: ApiKeyScope,
): boolean {
  return type === "user" || !USER_TOKEN_ONLY_SCOPES.includes(scope);
}

// Every token starts with this, so leaked keys are easy to recognise and scan for
export const API_KEY_TOKEN_PREFIX = "tmcp_";

export function isApiKeyScope(value: unknown): value is ApiKeyScope {
  return (
    typeof value === "string" &&
    (API_KEY_SCOPES as readonly string[]).includes(value)
  );
}

// Stored scopes come from a Json column (MySQL) or a text array (PostgreSQL); unknown entries are dropped
export function parseApiKeyScopes(stored: unknown): ApiKeyScope[] {
  if (!Array.isArray(stored)) return [];
  return [...new Set(stored.filter(isApiKeyScope))];
}
