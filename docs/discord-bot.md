# Discord bot design

Status: accepted design for epic #394. The decisions are listed at the end.

One official Discord bot that any community can add to its Discord server with an invite link, then use to run its TMControlPanel setup from Discord: game servers, maps, players, groups and permissions, cloud machines, health and statuses, records and more. It works with the hosted panel at tmcontrolpanel.com and with self-hosted panels that are reachable from the internet.

## Goals and non-goals

Goals:

- One-click install for communities; no bot token or container to run.
- Every action runs with the permissions of the person who clicked, enforced by the panel.
- Interactive, rich messages (Components V2, buttons, selects, modals) as the primary interface; slash command options as shortcuts.
- No new path around the panel's authorization, auditing or the web/GBX split.

Non-goals for v1:

- A bot process inside each panel deployment. Communities can still self-host the open-source bot with their own Discord application.
- Panels that are not reachable from the internet. They can keep using plain Discord webhooks for event feeds.
- Billing or paid tiers.

## Architecture

```text
 Discord ──interactions (signed HTTPS)──▶ Bot service ──/api/v1 (user token)──▶ Panel (web)
    ▲                                      │   ▲                                   │
    └──────── REST (bot token) ────────────┘   └── signed webhooks (events) ───────┤
                                               │                                   ▼
                                               └──── WebSocket (live ticket) ──▶ GBX service
```

- **Bot service:** a separate repository (`tmservers/tmcontrolpanel-discord`), hosted by us on Coolify. Stateless HTTP handlers plus a small worker for live messages and bridges, backed by its own PostgreSQL database through Prisma. It never reads the panel database and never opens a dedicated-server connection.
- **Discord transport:** HTTP interactions (Discord POSTs signed interactions to `/interactions`); replies, follow-ups and channel messages go through Discord's REST API with the bot token. No gateway connection, unless the chat bridge needs Discord → game messages (see [Chat bridge](#chat-bridge)).
- **Panel access:** only `/api/v1`, with a token bound to the Discord user's panel account. The panel authorizes every call as it does for the browser.
- **Events from the panel:** the panel's existing webhook dispatcher sends signed generic webhooks to the bot, which renders them as Discord messages with buttons.
- **Live data:** for live status, leaderboards and the chat bridge, the bot obtains a short-lived WebSocket ticket from the panel and connects to the GBX service's existing live channels.
- **Discovery:** panels point at the bot with `DISCORD_BOT_URL` (defaults to the official service; empty turns the integration off), like `MARKETPLACE_INDEX_URL`.

## Authentication: integration tokens

### Today

An API key (`ApiKeys`) targets exactly one server or group. `authenticateApiKey` resolves it to an `Actor` whose claims are narrowed to that target with the role Admin, and the key stops working when its creator is no longer an admin of the target. That model cannot manage groups, permissions or cloud projects, and everyone using a shared key acts as its creator.

### User-bound tokens

Add a third target type to `ApiKeys`: **user**. Schema changes (both providers):

| Column               | Purpose                                                                      |
| -------------------- | ---------------------------------------------------------------------------- |
| `userId`             | The user the token acts as. Set only for user tokens.                        |
| `clientId`           | The OAuth client that holds it (`discord-bot`, or null for personal tokens). |
| `restrictServerIds`  | Optional allow-list of servers; null means everything the user can reach.    |
| `restrictGroupIds`   | Optional allow-list of groups.                                               |
| `restrictProjectIds` | Optional allow-list of cloud projects.                                       |
| `grantId`            | Links access tokens to their OAuth grant for revocation.                     |
| `label`              | Client context shown in the panel, for example the Discord server name.      |

`apiKeyTarget` gains `{ type: "user"; userId }`. For a user token, `authenticateApiKey`:

1. Loads the user with `actorForLogin` on every request, so role changes and deletion apply immediately.
2. Uses the user's **live claims**, filtered to the restriction lists, instead of `apiKeyClaims`. `admin` stays as the user has it, but every endpoint still requires its scope, and admin-only areas need dedicated scopes (`admin:users`), so a panel admin's token does not silently get panel-wide power.
3. Sets `principal.servers` to the servers the filtered claims can reach.
4. Sets `actor.displayName` to `<nickname> (via <client name>)` and keeps `apiKeyId` so audit entries record both the user and the token.

`publicApiRoute` needs no structural change: it already authenticates, checks the scope and the server, and runs the handler as `principal.actor`. Endpoints that are not server-scoped (groups, cloud projects, users) check their own target against the actor, as their Server Actions already do.

Rate limits: per token as today, plus a per-user bucket so one user cannot multiply their limit with many tokens.

### OAuth2 authorization server

The panel issues user tokens through the authorization code flow with PKCE:

- `GET /oauth/authorize`: logged-out users go through Nadeo login and come back. The consent screen shows the client, the scopes in plain language (`API_KEY_SCOPE_DESCRIPTIONS`), optional resource restrictions and client context (Discord server and user name).
- `POST /oauth/token`: `authorization_code` and `refresh_token` grants. Access tokens last 1 hour; refresh tokens last 60 days, rotate on every use, and reuse of an old refresh token revokes the whole grant.
- `POST /oauth/revoke` and metadata at `/.well-known/oauth-authorization-server`.
- **Clients:** the official bot is a built-in client whose redirect URI is derived from `DISCORD_BOT_URL`. Panel admins can register other clients later (for example the MCP server). Exact redirect URI match, PKCE (S256) and `state` required.
- **Settings → Connected apps** lists the user's grants with scopes, restrictions, label, created and last used, and a revoke button. Panel admins see all grants.
- On revocation the panel calls the client's revocation webhook, if registered, so the bot updates immediately.

Tokens keep the `tmcp_` prefix and are stored as sha256 hashes, like today. Use a maintained library for the protocol parts if it fits Next.js route handlers (`oauth4webapi` style primitives); otherwise the flow is small enough to implement and test directly. It must not interfere with NextAuth's own routes.

### Scopes

New scopes extend `packages/shared/src/api-keys.ts`. User-token-only scopes are marked; server and group keys cannot carry them.

| Scope                                      | Covers                                                                            |
| ------------------------------------------ | --------------------------------------------------------------------------------- |
| `status:read`                              | Server status, status page settings                                               |
| `watchdog:read`, `watchdog:write`          | Watchdog config, events, acknowledge                                              |
| `groups:read`, `groups:write`              | Groups and their servers (user only)                                              |
| `members:read`, `members:write`            | Group and server members and roles (user only)                                    |
| `bans:read`, `bans:write`                  | Shared group ban lists                                                            |
| `cloud:read`, `cloud:power`, `cloud:write` | Cloud projects, machines, metrics, power, create/delete, match events (user only) |
| `controllers:read`, `controllers:write`    | Server controllers                                                                |
| `tasks:read`, `tasks:write`                | Scheduled tasks                                                                   |
| `snapshots:read`, `snapshots:write`        | Snapshots                                                                         |
| `webhooks:read`, `webhooks:write`          | Outbound webhooks                                                                 |
| `records:read`                             | Records, player profiles                                                          |
| `audit:read`                               | Audit log                                                                         |
| `live:read`                                | Live WebSocket tickets                                                            |
| `admin:users`                              | Panel users and roles (user only, panel admins only)                              |

The bot asks for a default set (read scopes plus `players:write`, `game:write`, `jukebox:write`, `chat:write`) and users widen or narrow it on the consent screen. Commands that need a missing scope say which one and offer to re-link.

## Permission model

```text
allowed = panel permission of the linked user (live)
        ∧ token scopes
        ∧ token resource restrictions
        ∧ guild role policy
```

- The panel is the only authority. The bot's role policy can hide or block commands, never grant.
- **Unlinked members** can only use commands the guild marks public. Public commands call the panel with the token of the guild admin who connected the panel, restricted to `status:read`, `players:read`, `maps:read`, `records:read` and `matches:read`, and only for bound servers.
- **Buttons are authorized as the clicker.** A moderator's public message does not hand its buttons to everyone in the channel: each click re-checks the clicking user's link, role policy, scopes and panel permission.

## Live data

The GBX service already streams per-server channels (`/ws/live/:id` with chat and match events, `/ws/players/:id`, `/ws/map/:id`, `/ws/servers`) to browsers that present a 60-second ticket signed with `WS_TICKET_SECRET`. Channels send a snapshot first, resync after worker failover, and close after a maximum lifetime.

Add `POST /api/v1/live-tickets` (`live:read`) that signs a ticket with the token actor's filtered claims and returns it with `GBX_SERVICE_WS_URL`. The bot connects directly to the GBX service, exactly like a browser.

- No new streaming code in the web process, and the web process still never touches a dedicated server.
- Failover and snapshots already work.
- Cost: the WebSocket message format becomes a public contract. Add a protocol version field and document the messages the bot uses; breaking changes need a new channel version.
- The bot requests a new ticket on every reconnect (lifetime expiry, failover), so revoked access ends at the next reconnect at the latest. The ticket lifetime and the channel maximum lifetime bound the delay.

This replaces the SSE endpoint first planned in #414. The GBX WebSocket URL is already reachable from the internet, since browsers use it.

## Event feeds and alerts

The panel sends events to the bot as **generic signed webhooks**, and the bot renders and posts them.

1. A guild admin runs `/feed add` in a channel. The bot creates a generic webhook target on the panel (`webhooks:write`) pointing at `https://<bot>/panel/events/<feedId>`, with a per-feed secret and the chosen events. The target is marked with the bot's client id.
2. The GBX service's dispatcher delivers with its existing retries and `SIGNATURE_HEADER` signature.
3. The bot verifies the signature, renders a Components V2 message (state colours, buttons such as Restart, Acknowledge, Open in panel) and posts it with the bot token.

Why not Discord webhooks: interactive components through Execute Webhook need an application-owned webhook and `?with_components=true`, and component-only messages through application-owned webhooks have had bugs. Rendering in the bot keeps all Discord layout code in one place, lets alerts update in place ("acknowledged by …"), and the panel needs no Discord component code. Plain Discord webhooks stay available for panels without the bot.

Requirements on the panel side: webhook endpoints in the public API, the `clientId` marker on targets, cleanup when the grant is revoked, and a few new events (`map.changed`, `player.reported`, `admin.called`, `cloud.machine.state_changed`, `controller.crashed`, `scheduled_task.failed`; of these `cloud.machine.state_changed` and `scheduled_task.failed` exist, `controller.crashed` is deferred because nothing watches controller containers in the background yet).

## Panel pages

With `DISCORD_BOT_URL` set (the default), server and group admins get a **Discord** page (server navigation, and **Groups → Discord**). It lists the grants of the `discord-bot` client that can act on the resource (their restrictions include it, or the user reaches it and the grant is unrestricted) with the Discord server name, the linked panel user, scopes and last use, and the webhooks the bot manages there. Revoking a grant follows the Connected apps rules (the linked user, or `api-keys:revoke`); admins of the resource can delete the bot's webhooks on it. **Add to Discord** builds the invite link (`bot applications.commands`) from `DISCORD_BOT_APPLICATION_ID`, with the reminder to run `/connect <panel URL>`; without the id the button is hidden. Settings → Connected apps shows the Discord server name, and panel admins with `api-keys:view` see every user's grants there. An empty `DISCORD_BOT_URL` hides all of this, and the OAuth client is disabled.

## Connecting a guild

1. A member with Manage Server invites the bot (`bot applications.commands`, minimal permissions: View Channel, Send Messages, Embed Links, Attach Files for charts).
2. `/connect [panel_url]` (default tmcontrolpanel.com). The bot validates the URL: HTTPS only, no private, loopback or link-local addresses (checked again at every request, against DNS rebinding), no redirects to such addresses, then `GET /api/v1/meta` to check that it is a panel, its version, and that the integration is enabled.
3. The admin links their account (`/link`), then binds servers, groups and cloud projects with `/setup`. Binding requires panel admin rights on the resource, checked with the admin's own token.
4. Other members run `/link` when they first use a command that needs it.

A guild has one panel. `/disconnect` revokes every grant held for that guild and deletes its webhook targets.

**Bot removal detection:** without a gateway, the bot does not get guild-leave events. The `APPLICATION_DEAUTHORIZED` webhook event identifies the user, not reliably the guild. The bot therefore also treats `Unknown Guild` and `Missing Access` REST errors as removal, and runs a daily sweep of `GET /users/@me/guilds` to clean up guilds it has left.

## Linking users

`/link` replies ephemerally with a button to the panel's authorize URL. `state` binds the request to the guild and Discord user and expires after 10 minutes. The panel redirects to `https://<bot>/oauth/callback`, the bot exchanges the code, stores the tokens and confirms with an ephemeral follow-up.

- One link per (guild, Discord user). The same person in two guilds links twice, so one guild cannot use a link created in another.
- `/whoami` shows the linked account, scopes and reachable servers; `/unlink` revokes the grant on the panel.

## Discord interface

- **Components V2** (`IS_COMPONENTS_V2` flag): containers, sections with thumbnails, text displays, separators, media galleries, buttons and selects. A shared kit (#441) provides server, player, map, machine, member and result cards, pagination, select-then-act, confirmations, modals and progress messages.
- **Custom ids** are compact, HMAC-signed and expiring: action, target, nonce. Expired buttons reply "expired, run the command again".
- **Response time:** Discord requires an answer within 3 seconds; anything that calls the panel defers first. Interaction tokens last 15 minutes; longer flows (cloud machine creation) continue as bot-owned channel messages or DMs.
- **Control panels** (#442): `/server panel`, `/group panel`, `/cloud panel`, `/admin panel`, with sub-views edited in place.
- **Destructive or costly actions** always show a confirmation card stating exactly what will happen.

## Chat bridge

Game → Discord uses the `/ws/live/:id` channel's `playerChat` messages, posted in batches.

Discord → game needs either:

- **`/say` only:** no privileged intent and no gateway. Simple, but not a real bridge.
- **Real bridge:** a gateway connection with the Message Content intent. Under Discord's current policy, apps below a user-based threshold can enable it in the Developer Portal; above it they apply and reapply yearly. The gateway would run as a single sharded worker that only handles bridge channels.

v1 ships the game → Discord mirror and `/say`. A real bridge comes later if communities ask for it.

## Bot data model

| Table             | Contents                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| `guilds`          | Discord guild id, panel URL, panel version, connected by, connected at                           |
| `links`           | Guild, Discord user, panel user id and name, encrypted access and refresh tokens, scopes, expiry |
| `bindings`        | Guild, resource type (server, group, project), resource id, default flag                         |
| `role_policies`   | Guild, Discord role id, allowed command groups                                                   |
| `public_commands` | Guild, command groups available to unlinked members                                              |
| `feeds`           | Guild, channel, panel webhook target id, encrypted secret, events                                |
| `live_messages`   | Guild, channel, message id, servers, layout, last hash                                           |
| `bridges`         | Guild, channel, server, owner worker, lease expiry                                               |
| `audit`           | Guild, Discord user, panel user, command, target, result, time (kept 90 days)                    |

Tokens use envelope encryption: a random data key per row encrypts the tokens (AES-256-GCM), and a master key from the secret store encrypts the data keys. Rotating the master key re-wraps data keys without touching tokens.

## Panel compatibility

`GET /api/v1/meta` (unauthenticated) returns the panel version, API version, supported scopes, the OAuth metadata URL and whether the Discord integration is enabled. The bot requires the first panel release that ships user tokens and OAuth, and hides commands whose scopes the panel does not list.

## Threat model

| Threat                                    | Mitigation                                                                                                                                                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bot database stolen                       | Tokens encrypted with a master key held outside the database; access tokens expire within an hour; refresh tokens rotate; mass revocation by client id on the panel.    |
| Bot host compromised                      | Same as above, plus scopes and restrictions limit damage; panels can disable the client with `DISCORD_BOT_URL` or revoke all its grants; audit shows "via Discord bot". |
| Malicious panel URL (SSRF)                | HTTPS only, block private ranges at connect and at every request, no redirects to blocked addresses, response size and time limits.                                     |
| Forged or replayed interactions           | Ed25519 signature and timestamp checks; idempotency keys for button actions.                                                                                            |
| Guild admin escalates through role policy | Policies only restrict; the panel authorizes every call as the clicking user.                                                                                           |
| Public message buttons used by others     | Every click re-authorized as the clicker.                                                                                                                               |
| Discord account takeover                  | Same exposure as a stolen panel session for that user; links are per guild; users and panel admins can revoke grants.                                                   |
| `/say` and bridge abuse                   | Rate limits, mention sanitising (no `@everyone`), length limits, Trackmania formatting stripped, per-guild block list.                                                  |
| Forged panel events                       | Per-feed HMAC secret, timestamp window, feed id in the path.                                                                                                            |

## Data retention and privacy

- Guild data is deleted on `/disconnect`, on bot removal, and by the daily sweep.
- A user's link is deleted on `/unlink`, `/forget`, grant revocation, or deletion of their panel account (the panel revokes their grants and notifies the bot).
- The bot audit log is kept 90 days.
- The privacy policy page and `docs/privacy.md` list the stored data and processors (Discord, hosting).

## Delivery plan

MVP:

1. Panel: user tokens (#400), OAuth (#401), scopes (#402), meta endpoint (#403), `/me` and status (#405, #406), live tickets.
2. Bot: scaffold (#397), Discord apps (#398), connect (#417), link (#418), setup (#419), framework (#420), component kit (#441), panel integration page (#421).
3. Features: status and live status (#423, #424), moderation (#425), game control (#426), feeds and alerts (#428).

Later: maps, records, server administration, groups and permissions, cloud, control panels, in-game reports, chat bridge.

## Decisions

| Topic           | Decision                                                                                                                                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Hosting         | Coolify on the VPS, deployed from the public bot repository, with its own PostgreSQL container.                                         |
| ORM             | Prisma, like the panel.                                                                                                                 |
| Personal tokens | Ship with OAuth: users can create user-bound tokens under Settings → API tokens for scripts.                                            |
| Public commands | Unlinked members can use public read commands, which run with the connecting admin's token restricted to read scopes and bound servers. |
| Live data       | `POST /api/v1/live-tickets` and the GBX service's existing WebSocket channels; no SSE endpoint.                                         |
| Event feeds     | Generic signed webhooks from the panel to the bot; the bot renders and posts.                                                           |
| Chat bridge     | Game → Discord mirror and `/say` in v1; no gateway or privileged intent.                                                                |
| MVP             | As listed under [Delivery plan](#delivery-plan).                                                                                        |
