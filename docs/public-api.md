# Public API

TMControlPanel has a versioned HTTP API at `/api/v1` for tools outside the panel: scoreboards, Discord bots, tournament software and scripts. Requests authenticate with an API key that a server or group admin creates in the panel.

The OpenAPI 3.1 description is served at `/api/v1/openapi.json`; import it into Bruno, Postman, Insomnia or a client generator. Its server URL is the address you fetched it from, so imported requests work without editing. An interactive reference at `/api/v1/docs` is linked from every API Keys page.

The document is generated from the same contract the routes use, so it cannot lag behind them: every `/api/v1` endpoint has a summary, a tag (with a description), its scope in `x-required-scope` (absent when any valid key may call it), the error responses it can give with example bodies, and an example response or request per tag. A test walks every route file under `apps/web/src/app/api/v1` and fails when one is missing from the document. The OAuth endpoints are included under the `OAuth` tag. They live at the panel root, not under `/api/v1`, so those operations carry their own `servers` entry pointing at the panel's origin.

### Clients

There is no published client package. Generate types from `openapi.json` instead, so a client always matches the panel it talks to and no release of a package has to follow a panel release. The Discord bot does this with [openapi-typescript](https://openapi-ts.dev) (`bun run gen-api-types` writes `src/panel/schema.d.ts`) and a small typed `fetch` wrapper:

```sh
bunx openapi-typescript https://panel.example.com/api/v1/openapi.json -o schema.d.ts
```

Check `apiVersion` from `GET /api/v1/meta` against the version your client was generated for before you trust the shapes, and regenerate when it changes. The contract lives in `packages/shared/src/public-api` if you want the zod schemas themselves instead.

## API keys

A key belongs to exactly one server or one group:

| Key        | Created by                                   | Reaches                             |
| ---------- | -------------------------------------------- | ----------------------------------- |
| Server key | Admins of the server (direct or via a group) | That server                         |
| Group key  | Admins of the group                          | Every server currently in the group |

Panel admins can create either kind for any server or group. Group moderators and server moderators cannot create keys, and neither can users who only have the `groups:edit` or `servers:edit` permissions.

Create keys here:

- **Server key:** the server's **API Keys** page in the sidebar.
- **Group key:** **Admin → Groups**, then **API keys** in the group's row menu.

The panel shows the key once, when it is created. Only a hash is stored, so a lost key cannot be shown again; revoke it and create a new one.

### When a key stops working

A key is checked on every request. It stops working when:

- it is revoked or expires;
- its server or group is deleted;
- its creator is no longer an admin of its server or group, or the creator's account is deleted. Keys are not downgraded to the creator's new role; they stop working completely.

A group key follows the group: a server added to the group is reachable right away, and a server removed from the group is not.

A key never grants more than its server or group. A key created by a panel admin is still confined to its target.

### Scopes

Every key has one or more scopes:

| Scope               | Allows                                                                                                                                               |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server:read`       | Server info                                                                                                                                          |
| `players:read`      | Connected players, bans, blacklist and guestlist                                                                                                     |
| `players:write`     | Kicking, banning and forcing players to spectate; managing the blacklist and guestlist and their files; fake players                                 |
| `maps:read`         | The map list, the current and next map, and the map files on the server                                                                              |
| `maps:write`        | Adding, removing and reordering maps, also from Trackmania Exchange                                                                                  |
| `jukebox:read`      | Jukebox contents                                                                                                                                     |
| `jukebox:write`     | Queueing, removing and reordering maps, and clearing the jukebox                                                                                     |
| `game:read`         | The game mode script, its settings and opponent visibility                                                                                           |
| `game:write`        | Restarting, skipping, jumping and pausing; changing the game mode, its settings and opponent visibility; match settings files; points; script events |
| `chat:read`         | The chat history; the searchable chat log of servers where the key's user moderates                                                                  |
| `chat:write`        | Sending chat messages, shown as `[Admin] <key name> (API key)`                                                                                       |
| `commands:write`    | Executing built-in and plugin chat commands as the key's creator                                                                                     |
| `settings:read`     | Server settings and the join link, passwords included                                                                                                |
| `settings:write`    | Changing server settings, passwords included                                                                                                         |
| `plugins:read`      | Installed plugins and their settings, without secrets; the dedicated server's script plugin                                                          |
| `plugins:write`     | Installing marketplace plugins, enabling, configuring, updating and uninstalling plugins; the dedicated server's script plugin                       |
| `files:read`        | Reading files on the dedicated server, configs included                                                                                              |
| `files:write`       | Creating, changing, moving and deleting files on the dedicated server                                                                                |
| `records:read`      | Map leaderboards, personal bests and player profiles                                                                                                 |
| `matches:read`      | Recorded matches and their records                                                                                                                   |
| `audit:read`        | The audit log entries the key can see, secrets redacted                                                                                              |
| `live:read`         | Tickets for the live WebSocket channels: chat, map, match and server events; the `players` channel also needs `players:read`                         |
| `status:read`       | Live status of servers (online state, player counts, current map and mode); the status page settings and link                                        |
| `watchdog:read`     | Health watchdog settings and recent watchdog events                                                                                                  |
| `watchdog:write`    | Changing the health watchdog settings                                                                                                                |
| `tasks:read`        | Scheduled tasks with their next run and last result                                                                                                  |
| `tasks:write`       | Creating, changing, enabling, disabling, deleting and running scheduled tasks                                                                        |
| `snapshots:read`    | Configuration snapshots and comparisons, without passwords or secret plugin settings                                                                 |
| `snapshots:write`   | Taking snapshots, restoring them, and cloning them onto other servers the key reaches                                                                |
| `webhooks:read`     | Webhooks of the key's server or group and their events, with masked URLs                                                                             |
| `webhooks:write`    | Creating, changing, testing, rotating the secret of and deleting webhooks of the key's server or group                                               |
| `controllers:read`  | The server controller's type, version, container state and recent logs, secrets masked                                                               |
| `controllers:write` | Starting, stopping, restarting and updating the server controller                                                                                    |
| `cloud:read`        | Cloud projects you are a member of and their machines, without provider credentials; personal tokens only                                            |
| `cloud:power`       | Starting, stopping and rebooting cloud machines; personal tokens only                                                                                |
| `groups:read`       | Groups you belong to or administer, with role and servers; `GET /groups` and `GET /groups/{groupId}`                                                 |
| `groups:write`      | Creating, renaming and deleting groups; adding and removing their servers                                                                            |
| `members:read`      | Members and roles of groups you moderate or administer, and direct members of servers you administer                                                 |
| `members:write`     | Adding, removing and changing the role of group and server members                                                                                   |
| `bans:read`         | Shared ban lists of groups you moderate or administer                                                                                                |
| `bans:write`        | Adding and removing shared bans of groups you moderate or administer                                                                                 |
| `admin:users`       | Listing panel users and changing their permissions or deleting them; personal tokens of users with the matching panel permissions only               |

`GET /api/v1/servers` works with any key.

`GET /api/v1/me` needs no scope but only works with a personal token; server and group keys get `403`. It returns the user's id, login, nickname, avatar, panel admin flag, panel-wide permissions, group and cloud project roles, the number of servers the token reaches, and the token's own scopes and restrictions. Roles are live and already narrowed to the token's restrictions.

For a personal token, `GET /api/v1/servers` lists only the servers you can reach within the token's restrictions, each with your highest `role`, how you reach it (`access`: `panel-admin`, `direct` or `group`) and whether the panel is `online` to it. `?q=` searches names case-insensitively (names that start with it come first) and `?limit=` (1 to 100, default 100 for personal tokens) caps the result, which suits autocomplete. Server and group keys get the plain list as before. Group and cloud project discovery come with their own endpoints.

`files:write` can rewrite any file below `UserData`, including the dedicated server's config with its passwords. Give it only to tools you trust as much as a server admin.

Some panel actions are not in the API: reconnecting or disconnecting the panel from a dedicated server and resending manialinks need a panel-wide permission that keys never hold, and private plugin uploads are managed in the panel only.

Scheduled tasks and snapshots follow the panel's rules: they act as the key's creator, need a server admin's role, and are audited under the same actions (`server.scheduled-tasks.*`, `server.snapshots.*`). Restoring or cloning a snapshot overwrites live configuration, so the body must include `"confirm": true`; both take an automatic snapshot first and never touch passwords. Cloning needs a key that reaches the target server as well, so only a group key can clone between its servers. Snapshot contents and comparisons show secret plugin settings as `[redacted]`.

Installing or updating a plugin through the API needs the same consent as the panel: list every capability the version asks for in `acceptedCapabilities`. Private uploaded plugins are installed and updated in the panel only.

### Webhooks

With `webhooks:read` and `webhooks:write` a key manages the webhooks described in [Outbound webhooks](webhooks.md):

| Endpoint                                            | Who                                                     |
| --------------------------------------------------- | ------------------------------------------------------- |
| `/servers/{serverId}/webhooks[/{webhookId}[/test]]` | Server keys, and group keys for any server in the group |
| `/groups/{groupId}/webhooks[/{webhookId}[/test]]`   | Only keys of that group                                 |

Each has `GET` (list) and `POST` (create) on the collection, `GET`, `PATCH` and `DELETE` on a webhook, `POST …/test` to send a test delivery, and `POST …/rotate-secret` to replace the signing secret of a generic webhook (`{ "data": { "secret": "whsec_…" } }`, shown once; Discord webhooks are not signed and answer 400). A webhook is only reachable under the server or group it belongs to; group webhooks are not listed under a server.

Webhook URLs are never returned, only their scheme and host (`https://discord.com/…`), because the path often holds a token. Creating a generic webhook returns its signing secret once, in `secret`; store it then. Deleting is a soft delete, and changes are audited like panel changes. Webhooks created with an OAuth client carry its `clientId` and `grantId`, show "Managed by" in the panel, and are removed when that grant is revoked.

### Cloud projects and machines

Personal tokens with `cloud:read` list the cloud projects they may view and the machines in them. Server and group keys cannot carry the cloud scopes and are refused.

| Endpoint                                                 | Scope         | Notes                                                                                 |
| -------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------- |
| `GET /cloud/projects`                                    | `cloud:read`  | Your projects with provider and role; `q` filters by name, `limit` (default 25)       |
| `GET /cloud/projects/{projectId}/machines[/{machineId}]` | `cloud:read`  | Status, plan, region, public IP, panel servers on the machine and a monthly estimate  |
| `GET /cloud/projects/{projectId}/machines/{id}/metrics`  | `cloud:read`  | CPU and network for `from`/`to` (default last hour, at most 31 days), where supported |
| `POST /cloud/projects/{projectId}/machines/{id}/power`   | `cloud:power` | `{"action": "start" \| "stop" \| "reboot", "confirm": false}`                         |

Access follows the panel: viewing needs a project role or the panel-wide view permission, and power actions need the project's Admin role or the panel-wide manage permission. A token's project restrictions apply. Stop and reboot answer `409 ConfirmationRequired` while players are online on the machine, or when that cannot be checked, until the request repeats with `"confirm": true`. Power actions are audited. Provider tokens, SSH keys and machine labels are never returned.

Creating and deleting machines, power schedules and match events are not available yet.

### Groups and members

Group and member endpoints follow the panel's rules and use the live roles of the key's user:

| Endpoint                                                                | Scope                           | Who                                                                                           |
| ----------------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------- |
| `GET /groups` (`q`, `limit`), `GET /groups/{groupId}`                   | `groups:read`                   | Groups you are a member of, or all with `groups:view`/`groups:edit`; others answer 404        |
| `POST /groups`                                                          | `groups:write`                  | Personal tokens with `groups:create` and admin rights on the listed servers; you become Admin |
| `PATCH`, `DELETE /groups/{groupId}` (`?confirm=true`)                   | `groups:write`                  | Group admins or `groups:edit`/`groups:delete`; delete is a soft delete, personal tokens only  |
| `PUT`, `DELETE /groups/{groupId}/servers/{serverId}`                    | `groups:write`                  | Group admins who also administer the server                                                   |
| `GET`, `POST /groups/{groupId}/members`, `PATCH`, `DELETE …/{userId}`   | `members:read`, `members:write` | Listing: group moderators and admins; changes: group admins                                   |
| `GET`, `POST /servers/{serverId}/members`, `PATCH`, `DELETE …/{userId}` | `members:read`, `members:write` | Direct server roles, for server admins; personal tokens only                                  |

Members are added by panel user ID or by Trackmania `login`; the user must already exist in the panel. Roles are `Admin`, `Moderator` and `Member`. A group always keeps one Admin: demoting or removing the last one answers 409 `LastAdmin`, and adding an existing member answers 409 `AlreadyMember`. A group key reaches its own group only (and cannot create or delete groups); server keys never reach groups or members. Changes are audited as `group.create`, `group.edit`, `group.delete`, `group.servers.add|remove`, `group.members.add|role|remove` and `server.members.add|role|remove`.

### Shared bans

Shared bans apply on every server of a group and are what the panel's group **Bans** dialog edits. They are separate from the per-server ban list under `/servers/{serverId}/bans`.

| Endpoint                                                                   | Scope        | Who                                                    |
| -------------------------------------------------------------------------- | ------------ | ------------------------------------------------------ |
| `GET /groups/{groupId}/bans` (`q`, `page`, `pageSize`)                     | `bans:read`  | Group moderators and admins, and panel admins          |
| `POST /groups/{groupId}/bans` (`login`, `nickName`, `reason`, `expiresAt`) | `bans:write` | The same; banning again replaces the reason and expiry |
| `DELETE /groups/{groupId}/bans/{banId}`                                    | `bans:write` | The same; a ban of another group answers 404           |

`login` may also be an account ID. `expiresAt` must be in the future; `null` bans permanently. Connected players on the group's servers are checked right away. A group key reaches its own group only. Changes are audited as `group.bans.add` and `group.bans.remove`.

### Panel users

`admin:users` is for personal tokens only and cannot be put on server or group keys. Every call also checks your live panel permission, exactly as Admin → Users does, so the scope alone grants nothing.

| Endpoint                                               | Permission     | Notes                                                     |
| ------------------------------------------------------ | -------------- | --------------------------------------------------------- |
| `GET /admin/users` (`q`, `page`, `pageSize`)           | `users:view`   | Users who have signed in, searchable by login or nickname |
| `GET /admin/users/{userId}`                            | `users:view`   |                                                           |
| `PATCH /admin/users/{userId}` (`admin`, `permissions`) | `users:edit`   | Panel-wide permissions from the panel's permission list   |
| `DELETE /admin/users/{userId}?confirm=true`            | `users:delete` | Soft delete; clears sign-in, admin flag and permissions   |

Responses hold id, login, nickname, admin flag, permissions, whether the user has signed in, and timestamps, never sign-in data, tokens or hashes. Only panel admins can edit or delete admins or grant admin; other managers can only grant or remove permissions they hold themselves. You cannot change your own admin flag or delete yourself, and the last panel admin cannot be demoted or deleted (409 `LastAdmin`). Changes are audited as `user.edit` and `user.delete`.

### Records, players, chat log and Trackmania Exchange

All of these are read-only and paged or capped.

| Endpoint                                                | Scope          | Notes                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /servers/{serverId}/maps/{mapUid}/records`         | `records:read` | Each player's best time on the server, fastest first, with `page` and `pageSize` (max 100). Players are shown by nickname, as in the panel.                                                                                                                                            |
| `GET /servers/{serverId}/maps/{mapUid}/records/{login}` | `records:read` | A player's personal best with rank; 404 without a finished time.                                                                                                                                                                                                                       |
| `GET /players?query=&limit=`                            | `players:read` | Players seen on the servers the key reaches; `limit` max 50.                                                                                                                                                                                                                           |
| `GET /players/{login}`                                  | `records:read` | Profile like the panel's player page, limited to servers and groups the key reaches. Moderation history only for moderators.                                                                                                                                                           |
| `GET /servers/{serverId}/chat/log`                      | `chat:read`    | Moderators and admins only, and only while the server's chat log is on (409 `ChatLogDisabled`). Filters `login`, `text`, `from`, `to`; newest first, `limit` max 100, `nextCursor` for older messages. Messages past the retention are not returned; whisper recipients are not shown. |
| `GET /servers/{serverId}/matches/latest`                | `matches:read` | The newest recorded match with its records; 404 without matches.                                                                                                                                                                                                                       |
| `GET /tmx/maps`, `/tmx/mappacks`, `/tmx/tags`           | `maps:read`    | Cached search on Trackmania Exchange by `name`, `author` (maps) and `tags` (names or IDs); `limit` max 50 and `after` from the previous page's `next`. 30 searches per minute and key.                                                                                                 |

### Managing keys

- Every admin of a server or group can rename and revoke all of its keys, not only their own.
- A server's API Keys page also lists the group keys that can reach it, read-only.
- **Admin → API Keys** lists every key. It needs the `api-keys:view` permission; revoking from there needs `api-keys:revoke`.
- Creating, renaming and revoking keys is recorded in the audit log of the server or group. Changes made through the API are audited like panel changes, under the key's creator, with the key recorded on the entry.

## Personal tokens

A personal token acts as you instead of as a server or group. Create one under **Settings → API tokens**: give it a name, its scopes, an optional expiry and, optionally, the servers and groups it is limited to. Restrictions work as follows. Picking servers, groups or both limits the token to them, and the kind you did not pick is stored as an empty list, meaning none of that kind: a token limited to groups has no direct server access, and a token limited to servers has no group access, although a picked server you only reach through a group stays reachable. A restricted token reaches no cloud projects. Picking nothing leaves the token unrestricted (stored as no list), which for panel admins and holders of the panel-wide `servers:view` permission hands over every server, so they must tick **Full panel access** to confirm it. The same choice is required on the OAuth consent screen and is enforced server-side. Tokens created before this rule keep their stored lists: a missing list still means all of that kind. Like keys, the token is shown once and only its hash is stored.

A personal token is checked against your account on every request:

- It uses your current roles. Losing a role or being removed from a server takes effect on the next request; a deleted account's tokens stop working.
- It needs the endpoint's scope even when your role would allow the action. A token with only `players:read` cannot kick, even for a server admin.
- A server limit also applies to the servers of your groups. A limited token of a panel admin acts as Admin of the listed servers and groups only, without panel-wide permissions.
- A limited token whose servers and groups you can no longer reach stops working.

Changes made with a personal token are audited under your account with the token recorded on the entry, and chat shows you as `<nickname> (via personal token)`. You can rename and revoke your tokens in Settings; **Admin → API Keys** lists them too, for revoking with `api-keys:revoke`.

## OAuth

Integrations such as the Discord bot obtain a personal-token-style user token through the OAuth 2 authorization code flow. Only PKCE with `S256` is supported, and `state` is required. Clients are public (no client secret). The authorization server metadata (RFC 8414) is at `/.well-known/oauth-authorization-server` and answers 404 when the panel has no registered client. These endpoints sit at the panel root, outside `/api/v1`, and are described in the OpenAPI document under the `OAuth` tag.

### Flow, step by step

1. **Discover.** `GET /api/v1/meta` returns `oauth.metadataUrl`; fetch it for the endpoint URLs and `scopes_supported`.
2. **Prepare PKCE.** Create a random `code_verifier` (43 to 128 URL-safe characters) and a random `state`. The `code_challenge` is the base64url SHA-256 of the verifier.
3. **Send the user to the consent screen.** `GET /oauth/authorize?response_type=code&client_id=<id>&redirect_uri=<uri>&scope=<space separated>&state=<state>&code_challenge=<challenge>&code_challenge_method=S256`. Logged-out users sign in first and return. The user can narrow the requested scopes and limit the token to servers and groups, but never widen the request. Leaving the restrictions empty needs the **Full panel access** confirmation for panel admins and holders of `servers:view`. `client_context` (up to 191 characters) is shown as plain text and stored as the grant's label.
4. **Receive the code.** The browser is redirected to your `redirect_uri` with `code` and your `state` (check it), or with `error`, `error_description` and `state` when the user refuses or the request is invalid. A wrong `client_id` or `redirect_uri` shows an error page instead of redirecting.
5. **Exchange it.** `POST /oauth/token`, form-encoded, with `grant_type=authorization_code`, `client_id`, `redirect_uri`, `code` and `code_verifier`. The answer holds `access_token`, `refresh_token`, `token_type: "Bearer"`, `expires_in` (seconds) and the granted `scope`.
6. **Call the API.** `Authorization: Bearer <access_token>`, like a key. The token acts as the user, with their live roles, narrowed to the granted scopes and restrictions (see [Personal tokens](#personal-tokens)). `GET /api/v1/me` shows what the token may do.
7. **Refresh.** Before `expires_in` runs out, `POST /oauth/token` with `grant_type=refresh_token`, `client_id` and `refresh_token`. The scope cannot be changed while refreshing. Every refresh returns a new refresh token and invalidates the old one.
8. **Revoke.** `POST /oauth/revoke` (form-encoded `token`, `client_id`) revokes the whole grant of an access or refresh token of that client.

Codes last 5 minutes and work once; replaying one revokes what it produced. Access tokens last 1 hour and refresh tokens 60 days. Presenting an already used refresh token revokes the whole grant. Token and revoke errors follow RFC 6749: `{ "error": "invalid_grant", "error_description": "…" }` with status 400, or 429 with `Retry-After` when rate limited per client IP.

Clients are registered by the panel. The official bot is built in, with client ID `discord-bot` and the redirect URI `<DISCORD_BOT_URL>/oauth/callback`, matched exactly; it exists while `DISCORD_BOT_URL` is set.

Users see and revoke grants under **Settings → Connected apps**; holders of `api-keys:view` or `api-keys:revoke` can list all users' grants and revoke them. Revoking a grant also removes the webhooks that client created.

## Requests

Send the key as a bearer token:

```sh
curl -H "Authorization: Bearer tmcp_…" https://panel.example.com/api/v1/servers
```

The API never uses the panel's session cookie; a request without a valid key gets `401`.

Bodies are JSON. A body whose fields all have defaults, such as the kick reason, may be left out.

```sh
# Queue a map from the server's map list
curl -X POST -H "Authorization: Bearer tmcp_…" -H "Content-Type: application/json" \
  -d '{"uid":"<map uid>"}' \
  https://panel.example.com/api/v1/servers/<server id>/jukebox

# Kick a player
curl -X POST -H "Authorization: Bearer tmcp_…" \
  https://panel.example.com/api/v1/servers/<server id>/players/<login>/kick
```

Responses wrap their result in `data`. Lists of matches are paged with `page` (from 1) and `pageSize` (up to 100) and include `pagination`:

```json
{
  "data": [
    {
      "id": "…",
      "mode": "…",
      "map": { "uid": "…", "name": "…" },
      "recordCount": 12,
      "createdAt": "2026-10-20T10:00:00.000Z"
    }
  ],
  "pagination": { "page": 1, "pageSize": 20, "total": 41 }
}
```

The match list only holds matches with at least one finished (non-DNF) record. A match without one is not listed, but can still be fetched by its id.

Times are in milliseconds and `-1` is a DNF. Names can contain Trackmania formatting tags.

### Audit logs

`GET /api/v1/servers/<server id>/audit-logs` lists a server's audit log, newest first, paged like matches. It holds the server's entries that its admins see under **Admin → Audit logs**, never another server's or group's, and needs a key whose creator is still an admin of the server. Filters:

- `actor`: login of the panel user who made the change.
- `action`: an exact action such as `server.settings.edit`, or a family such as `server.players.*`.
- `from` and `to`: ISO 8601 times; `from` is inclusive, `to` exclusive.

`GET /api/v1/audit-logs` lists every entry the key can see across servers and groups, newest first, paged by cursor: pass `nextCursor` as `cursor` for older entries (`limit` up to 100, default 50). Visibility is the panel's: panel admins and holders of the audit permission see everything; otherwise only entries of servers, groups and cloud projects the key's user administers. Server keys see their server, group keys their group and its servers, and a personal token's restrictions apply. Entries carry `target` (`type` and `id`). Besides `actor`, `action`, `from` and `to` it filters by `server` or `group` (not both) and `actor` also takes a user ID.

Values under secret-looking keys in `details` (passwords, secrets, tokens, API keys) are replaced with `[redacted]`. Changes made through an API key name the key in `via`; it is `null` for changes made in the panel.

### Status and watchdog

- `GET /servers/{serverId}/status` and `GET /servers/status?ids=a,b` answer from a cache of about 10 seconds, like the public status page. While the GBX service reports a server offline, no call reaches the dedicated server. The batch variant returns every server the key reaches when `ids` is left out, and answers `403` when any given ID is out of reach. `joinLink` is only filled for keys that also have `settings:read`, because it contains the server password.
- `PUT /servers/{serverId}/watchdog` keeps the settings it is not given. A key cannot link a new cloud machine: pointing restart or power cycle at a different target needs a cloud project admin in the panel. Keeping an approved target and changing thresholds works.
- `GET /servers/{serverId}/watchdog/events` returns the watchdog events the GBX service stored for the server, newest first, kept for 30 days. `recorded` is always `true` and only remains for compatibility.
- `POST /servers/{serverId}/watchdog/acknowledge` (`watchdog:write`) silences the ongoing incident: no more recovery attempts or `gave_up` alerts, and a `watchdog.acknowledged` event is emitted. It answers 409 when no incident is ongoing and `204` when repeated. The `recovered` event still follows, and an incident after recovery alerts again. The request goes to the worker that owns the server; incident state is in that worker's memory, so after a handover the new owner opens a fresh incident.
- `GET /servers/{serverId}/status-page` needs `status:read`, since its link is meant to be shared. `PUT` needs `settings:write`, keeps the settings it is not given, and `regenerateSlug: true` gives the page a new link. The first save creates the page.

### Server controller

- `GET /servers/{serverId}/controller` answers `404` when no controller is linked. The panel only reads the container's state; it has no check for a newer release, so `canUpdate` says whether the panel can update the installation.
- `POST .../controller/{start|stop|restart|update}` run on the controller's machine over SSH, like the panel's buttons, and are audited as `server.controller.*` with the key in `via`. Updating pulls the latest image and answers `409` for installations the panel can't update.
- `GET .../controller/logs?lines=` returns the newest lines (default 200, at most 1000, at most 200,000 characters) with the secrets of the container's environment masked. Passwords that only exist in a controller's own files or database can't be recognised; see [server controllers](server-controllers.md#permissions).
- The key's creator needs admin rights on the server, as in the panel. Linking, installing, switching and removing stay panel-only, and no SSH or cloud credentials are ever returned.

### Errors

Errors have one shape:

```json
{
  "error": {
    "code": "MissingScope",
    "message": "This key lacks the maps:read scope"
  }
}
```

| Status | Meaning                                                                                                                                         |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | Invalid path, query or body; `issues` lists each problem                                                                                        |
| 401    | Missing, unknown, revoked or expired key, or the key's creator lost access                                                                      |
| 403    | The key lacks the scope, or cannot reach this server or group                                                                                   |
| 404    | Not found, for example a match or webhook of another server, or a map not on the server                                                         |
| 409    | The request conflicts with the server's state, such as removing its last map, running a disabled task or a snapshot restore already in progress |
| 413    | Body over 64 KB, or 16 MB for file contents                                                                                                     |
| 422    | The dedicated server refused the call; `message` has its reason                                                                                 |
| 429    | Rate limited; wait for the number of seconds in `Retry-After`                                                                                   |
| 500    | Unexpected failure                                                                                                                              |
| 503    | The dedicated server is not connected, or the file manager cannot be reached                                                                    |

A server the key cannot reach and a server that does not exist both answer `403`.

A path that does not exist answers `404`, and a wrong method `405`, without the JSON error body.

### Rate limits

Each key may make 120 requests a minute, with bursts of up to 30. The limit is per key and counts every request with a valid key, including ones that fail with `400` or `403`. A request over the limit answers `429` with a `Retry-After` header.

Personal tokens also share a per-user limit of 240 requests a minute, with bursts of up to 60, so creating more tokens does not raise your limit.

## Discovery

`GET /api/v1/meta` needs no key. Integrations call it to check that a URL is a TMControlPanel, and that it is recent enough, before they ask for credentials:

```json
{
  "name": "TMControlPanel",
  "version": "1.4.1",
  "apiVersion": "1.0.0",
  "scopes": ["server:read", "players:read", "…"],
  "oauth": {
    "metadataUrl": "https://panel.example.com/.well-known/oauth-authorization-server"
  },
  "discordBot": {
    "enabled": true,
    "url": "https://discord.tmcontrolpanel.com"
  },
  "branding": {
    "name": "TMControlPanel",
    "iconUrl": "https://panel.example.com/branding/icon.svg"
  }
}
```

- `version` is the panel release and `apiVersion` the version of this API; `scopes` lists the key scopes the panel supports, so clients can hide features it lacks.
- `oauth` holds the authorization server's `metadataUrl` (see [OAuth](#oauth)), or `null` when no client is registered.
- `discordBot` reflects `DISCORD_BOT_URL` on the web container: the official bot by default, `enabled: false` and `url: null` when it is set to an empty value.

The response holds no private data and may be cached for 60 seconds. It is rate limited to 30 requests a minute per client IP (bursts of 10), read from the `X-Real-IP` or `X-Forwarded-For` header set by the reverse proxy.

## Live data

Live events (chat, players, map and match changes) are not served by the panel. Get a short-lived ticket from the panel and connect to the GBX service's WebSocket channels with it, like the panel's own pages do.

### Tickets

`POST /api/v1/live-tickets` (`live:read`) returns a ticket for one channel:

```sh
curl -X POST -H "Authorization: Bearer tmcp_…" -H "Content-Type: application/json" \
  -d '{"channel":"live","serverId":"<server id>"}' \
  https://panel.example.com/api/v1/live-tickets
```

```json
{
  "data": {
    "ticket": "eyJ…",
    "url": "wss://gbx.example.com",
    "path": "/ws/live/<server id>",
    "expiresAt": "2026-12-11T10:01:00.000Z"
  }
}
```

| Channel   | Path               | Streams                                               | Needs                          |
| --------- | ------------------ | ----------------------------------------------------- | ------------------------------ |
| `live`    | `/ws/live/<id>`    | Chat, players joining and leaving, rounds and matches | `live:read`                    |
| `players` | `/ws/players/<id>` | The connected player list                             | `live:read` and `players:read` |
| `map`     | `/ws/map/<id>`     | The current map and map changes                       | `live:read`                    |
| `servers` | `/ws/servers`      | Connection state of the servers the key reaches       | `live:read`                    |

`serverId` is required for every channel except `servers`, and must be a server the key can reach. The `servers` channel lists the servers reachable through a group, so it is empty for a server key.

Open `url + path + "?ticket=" + ticket`. A ticket:

- is valid for 60 seconds and opens one socket;
- only opens the channel and server it was issued for;
- carries the key's access, never more than the key itself.

Each key may request 30 tickets a minute, on top of the general request limit. A non-browser client should not send an `Origin` header; a socket with an origin outside the service's `WS_ALLOWED_ORIGINS` is closed with `4403`.

### Lifetime and reconnecting

Access is checked when the socket opens. The service closes every socket after about 10 minutes (with up to 10% jitter) with code `4001`, so a revoked key or a lost scope ends at the next reconnect at the latest. Request a new ticket for every connection:

| Close code | Meaning                                                                           | What to do                                   |
| ---------- | --------------------------------------------------------------------------------- | -------------------------------------------- |
| `4001`     | The socket reached its lifetime                                                   | Reconnect at once with a new ticket          |
| `4401`     | Missing, invalid, expired or already used ticket, or a ticket for another channel | Get a new ticket; stop if that keeps failing |
| `4403`     | The ticket's access does not include this server, or the origin is not allowed    | Stop; reconnecting will not help             |
| `4404`     | The GBX service does not manage this server (yet)                                 | Retry a few times with a growing delay       |
| `1001`     | The server was removed                                                            | Stop                                         |
| other      | Network failure, restart or deploy                                                | Reconnect with a growing delay               |

The service pings every 30 seconds; standard WebSocket clients answer automatically.

Every channel sends its current state first, so a fresh connection never needs older messages. When a server moves to another GBX worker (failover, restart), open sockets stay connected and receive a fresh snapshot once the new worker owns the server; a client that was disconnected instead gets the snapshot when it reconnects.

### Messages

Messages are JSON objects:

```json
{ "type": "playerChat", "data": { "chat": { … } }, "v": 1 }
```

`v` is the protocol version, currently `1`. New message types and new fields can appear within a version, so ignore what you do not know. A breaking change to the messages below comes with a new version. The messages integrations may rely on:

| Channel   | Type         | `data`                                                                    |
| --------- | ------------ | ------------------------------------------------------------------------- |
| `live`    | `beginMatch` | `{ info: LiveInfo }`; also the snapshot sent on open and after a failover |
| `players` | `playerList` | `PlayerInfo[]`; also the snapshot                                         |
| `map`     | `activeMap`  | The current map's UID, or absent when unknown; the snapshot               |
| `servers` | `servers`    | `[{ id, name, hasFileManager, isConnected }]`; the snapshot               |

The shapes used above:

- `PlayerInfo`: `{ login, nickName, playerId, spectatorStatus, teamId }`.
- `LiveInfo`: the match state: `mode`, `type` (such as `rounds` or `timeattack`, empty until detected), `currentMap`, `isWarmUp`, `isPaused`, the mode's limits (`pointsLimit`, `roundsLimit`, `mapLimit`, `nbWinners`), `pointsRepartition`, `maps`, `teams`, `players` (by login, each a `PlayerRound`) and `activeRound`.
- `PlayerRound`: `{ login, accountId, name, team, rank, roundPoints, matchPoints, bestTime, bestCheckpoints, prevTime, prevCheckpoints, finalist, lastChance, winner, eliminated, connected }`.
- `ActiveRound`: `{ players }`, by login, each `{ login, accountId, time, checkpoint, hasFinished, hasGivenUp, isFinalist, isLastChance, isEliminated }`.

The TypeScript definitions are in `packages/shared/src/ws/channels.ts` and `packages/shared/src/types`.

## Contributing an endpoint

The API is contract first. Every endpoint is a `defineEndpoint` entry in `packages/shared/src/public-api/endpoints.ts`, with zod schemas for its parameters, body and response. The OpenAPI document and the route handlers are built from it:

1. Add the endpoint to the contract, with a scope from `packages/shared/src/api-keys.ts`.
2. Add `apps/web/src/app/api/v1/<path>/route.ts` exporting the method as `publicApiRoute(endpoint, handler)`. The wrapper authenticates, checks the scope and server, validates input and strips any output the contract does not declare.
3. Call an actor-based function (`*As(actor, ...)`) so the permission check and audit log are the same as in the panel.

Bodies are limited to 64 KB; an endpoint that needs more sets `maxBodyBytes`.

An endpoint that must work without a key sets `auth: "none"`, has no input, and uses `unauthenticatedApiRoute`, which rate limits per client IP and documents the operation without security.

`apps/web/test/public-api-endpoints.test.ts` fails when a contract endpoint has no route or a v1 route bypasses the contract.
