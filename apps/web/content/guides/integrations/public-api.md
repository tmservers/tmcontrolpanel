---
title: How to use the Trackmania server API
description: Create an API key, choose scopes and make your first request to read players, maps and match results from your Trackmania server over HTTP.
category: integrations
order: 2
updated: 2026-12-13
keywords:
  [
    trackmania server api,
    trackmania match results api,
    trackmania dedicated server rest api,
  ]
related: [webhooks, run-a-tournament, permissions]
---

At the end of this guide you have an API key and a working request against your Trackmania server. You can use the API for scoreboards, Discord bots, tournament software and scripts.

You need:

- A server or group in TMControlPanel, and the admin role on it. Panel admins can create keys for any server or group. Moderators cannot create keys.
- A tool that sends HTTP requests, such as `curl`.

## Pick a server key or a group key

| Key        | Created by           | Reaches                             |
| ---------- | -------------------- | ----------------------------------- |
| Server key | Admins of the server | That server                         |
| Group key  | Admins of the group  | Every server currently in the group |

Use a server key for one server. Use a group key for a tournament with several servers: a server you add to the group is reachable right away.

## Create an API key

For a server:

1. Open your server and choose **API Keys** in the sidebar.
2. Choose **Create API key**.
3. Enter a **Name** that says what will use the key.
4. Select the **Scopes**. Pick only what the tool needs.
5. Choose when it **Expires**: **Never**, **30 days**, **90 days** (the default) or **1 year**.
6. Choose **Create API key** and copy the key.

For a group, open **Admin > Groups**, open the group's menu and choose **API keys**.

> [!WARNING]
> The key is shown once. Only a hash is stored, so a lost key cannot be shown again. Revoke it and create a new one.

## Scopes

| Scope            | Allows                                                      |
| ---------------- | ----------------------------------------------------------- |
| `server:read`    | Server info                                                 |
| `players:read`   | Connected players, bans, blacklist and guestlist            |
| `players:write`  | Kick, ban, force spectator, blacklist and guestlist         |
| `maps:read`      | Map list, current and next map, map files                   |
| `maps:write`     | Add, remove and reorder maps, also from Trackmania Exchange |
| `jukebox:read`   | Jukebox contents                                            |
| `jukebox:write`  | Queue, remove and reorder queued maps                       |
| `game:read`      | Mode script, settings and opponent visibility               |
| `game:write`     | Restart, skip, pause, change mode and settings, points      |
| `chat:read`      | Chat history                                                |
| `chat:write`     | Send chat messages                                          |
| `commands:write` | Run chat commands as the key's creator                      |
| `settings:read`  | Server settings and join link, passwords included           |
| `settings:write` | Change server settings, passwords included                  |
| `plugins:read`   | Installed plugins and their settings, without secrets       |
| `plugins:write`  | Install, configure, update and remove plugins               |
| `files:read`     | Read files on the dedicated server, configs included        |
| `files:write`    | Create, change, move and delete files                       |
| `matches:read`   | Recorded matches and their records                          |

> [!WARNING]
> `files:write` can rewrite any file below `UserData`, including the server config with its passwords. Give it only to tools you trust as much as a server admin.

## Make your first request

Send the key as a bearer token. Replace `panel.example.com` with the address of your panel. This call works with any key and lists the servers the key can reach:

```bash
curl -H "Authorization: Bearer tmcp_your_key" \
  https://panel.example.com/api/v1/servers
```

Take a server id from the answer and list the players on it. This needs `players:read`:

```bash
curl -H "Authorization: Bearer tmcp_your_key" \
  https://panel.example.com/api/v1/servers/SERVER_ID/players
```

To read match results, use a key with `matches:read`:

```bash
curl -H "Authorization: Bearer tmcp_your_key" \
  "https://panel.example.com/api/v1/servers/SERVER_ID/matches?page=1&pageSize=20"
```

Then fetch one match at `/api/v1/servers/SERVER_ID/matches/MATCH_ID`.

Results are wrapped in `data`. Match lists are paged, with `pageSize` up to 100, and include `pagination`:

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

The match list only holds matches with at least one finished record. Times are in milliseconds, and `-1` means did not finish. Names can contain Trackmania formatting codes.

## Change something

Writes use `POST`, `PUT`, `PATCH` or `DELETE` with JSON bodies. To queue a map that is in the server's map list (`jukebox:write`):

```bash
curl -X POST -H "Authorization: Bearer tmcp_your_key" \
  -H "Content-Type: application/json" \
  -d '{"uid":"MAP_UID"}' \
  https://panel.example.com/api/v1/servers/SERVER_ID/jukebox
```

To kick a player (`players:write`):

```bash
curl -X POST -H "Authorization: Bearer tmcp_your_key" \
  https://panel.example.com/api/v1/servers/SERVER_ID/players/LOGIN/kick
```

Changes are recorded in the audit log under the person who created the key.

## Full reference

Every panel serves its own reference:

- Interactive: `https://panel.example.com/api/v1/docs`, also linked from every API Keys page.
- OpenAPI 3.1: `https://panel.example.com/api/v1/openapi.json`. Import it into Bruno, Postman, Insomnia or a client generator.

The [public API reference](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/public-api.md) on GitHub explains keys, errors and limits in detail.

## Errors and limits

Errors look like this:

```json
{
  "error": {
    "code": "MissingScope",
    "message": "This key lacks the maps:read scope"
  }
}
```

| Status | Meaning                                             |
| ------ | --------------------------------------------------- |
| 400    | Invalid path, query or body                         |
| 401    | Missing, unknown, revoked or expired key            |
| 403    | Missing scope, or the key cannot reach this server  |
| 404    | Not found                                           |
| 409    | Conflicts with the server's state                   |
| 429    | Rate limited, wait for the seconds in `Retry-After` |
| 503    | The dedicated server is not connected               |

Each key may make 120 requests a minute, with bursts of up to 30. For live updates, do not poll in a tight loop. Use [webhooks](/guides/integrations/webhooks) to be told when a match starts or finishes.

## Keep keys safe

- Use one key per tool, so you can revoke one without breaking the others.
- Set an expiry and rotate keys.
- Keep keys out of code repositories and browser code.
- A key stops working when its creator is no longer an admin of the server or group. Create keys from an account that will stay.

To revoke a key, use the key's menu on the **API Keys** page and choose **Revoke**.
