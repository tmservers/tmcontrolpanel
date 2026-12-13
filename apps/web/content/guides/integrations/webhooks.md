---
title: How to send Trackmania server notifications to Discord
description: Post match results, new records, bans and server problems from your Trackmania server to Discord, or send signed JSON to any URL, with webhooks.
category: integrations
order: 1
updated: 2026-12-13
keywords:
  [
    trackmania discord webhook,
    trackmania server discord notifications,
    trackmania match results discord,
  ]
related: [public-api, run-a-tournament, health-watchdog]
---

At the end of this guide your Trackmania server posts messages to a Discord channel when something happens: a match finishes, a record falls, a player is banned or the server goes down. You can also send the same events as JSON to your own service.

You need:

- A server or group in TMControlPanel, and the admin role on it.
- For Discord: a channel where you may manage webhooks.

## Create a Discord webhook

First get a URL from Discord.

1. In Discord, open the settings of the channel that should receive messages.
2. Open **Integrations**, then **Webhooks**, and create a new webhook.
3. Copy the webhook URL.

> [!WARNING]
> Anyone with this URL can post to your channel. Treat it like a password.

Then add it to the panel.

1. Open your server and choose **Webhooks** in the sidebar.
2. Choose **Create webhook**.
3. Enter a **Name** that says where the messages go, such as `#results`.
4. Set **Type** to **Discord embed**.
5. Paste the address into **URL**.
6. Select the **Events** you want.
7. Choose **Create webhook**.

Open the new webhook's menu and choose **Send test**. You should see a test message in Discord.

The type cannot be changed later. Changes take effect within about 30 seconds.

## Choose your events

| Event                 | When it is sent                                 |
| --------------------- | ----------------------------------------------- |
| `server.connected`    | The panel connected to the dedicated server     |
| `server.disconnected` | The connection to the server was lost           |
| `match.started`       | A match started                                 |
| `match.finished`      | A match finished, with the final standings      |
| `record.new`          | A new best time on this server                  |
| `player.kicked`       | A player was kicked                             |
| `player.banned`       | A player was banned or blacklisted              |
| `plugin.crashed`      | A plugin failed to load                         |
| `plugin.disabled`     | A plugin was turned off after errors            |
| `watchdog.unhealthy`  | The health watchdog found the server unhealthy  |
| `watchdog.recovering` | The watchdog ran a recovery action              |
| `watchdog.recovered`  | The server is healthy again                     |
| `watchdog.gave_up`    | The watchdog stopped after its maximum attempts |

A few ideas:

- A public results channel: `match.finished` and `record.new`.
- A private admin channel: `server.disconnected`, `player.banned`, `plugin.crashed` and the watchdog events.

Connect and disconnect events are only sent for a real change of the connection state. A full shutdown of the GBX service is not announced.

## Webhooks for a whole group

If you run several servers, add one webhook to their group. Open **Admin > Groups**, open the group's menu and choose **Webhooks**. You need to be an admin of the group.

Group webhooks also fire for every server in the group. On a server's **Webhooks** page they appear under **Group webhooks**, where only group admins can change them.

## Send JSON to your own service

Set **Type** to **Generic JSON** to post events to any URL. After you create it, the panel shows a signing secret once. Store it with your receiver. If you lose it, choose **Rotate secret** in the webhook's menu.

Each request looks like this:

```json
{
  "id": "delivery-event-id",
  "type": "match.finished",
  "occurredAt": "2026-01-02T03:04:05.000Z",
  "server": { "id": "server-id", "name": "My server" },
  "data": {
    "mode": "Rounds",
    "mapUid": "map-uid",
    "mapName": "Example map",
    "useTeams": false,
    "winnerTeam": 0,
    "winnerPlayer": "driver",
    "standings": [
      {
        "rank": 1,
        "login": "driver",
        "name": "Driver",
        "points": 10,
        "bestTime": 12345
      }
    ],
    "teams": []
  }
}
```

Times are in milliseconds.

The request carries these headers:

| Header             | Meaning                         |
| ------------------ | ------------------------------- |
| `x-tmcp-event`     | Event type                      |
| `x-tmcp-delivery`  | Delivery identifier             |
| `x-tmcp-timestamp` | Unix time in seconds            |
| `x-tmcp-signature` | `sha256=` and a hex HMAC-SHA256 |

The signature is computed over the timestamp, a dot and the exact raw body. Check it before you trust a request, reject timestamps older than five minutes and compare in constant time.

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

function verify(
  secret: string,
  timestamp: string,
  signature: string,
  rawBody: string,
) {
  const ts = Number(timestamp);
  if (!Number.isInteger(ts) || Math.abs(Date.now() / 1000 - ts) > 300)
    return false;
  const expected = Buffer.from(
    "sha256=" +
      createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex"),
  );
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
```

A Python version is in the [webhook reference](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/webhooks.md).

## Check deliveries and fix problems

Open the webhook's menu and choose **Delivery log**. It shows each attempt, the response status, the duration and any error. Logs are kept for seven days. Test deliveries are not logged.

The panel waits 10 seconds for an answer. Any 2xx response counts as success. It retries on 408, 429, 5xx and network errors, up to five attempts in total: after 30 seconds, 2 minutes, 10 minutes and 30 minutes. Other 4xx answers are not retried. Redirects are not followed.

If nothing arrives:

- Check that the webhook is **Enabled**.
- Check that the event you expect is selected.
- Use **Send test** and read the error.
- For Discord, a deleted webhook in the channel means you need a new URL. Choose **Edit** and paste it.

### Receivers on a private network

The panel blocks private and loopback addresses by default. To allow your own receiver, the operator of the panel sets `WEBHOOK_ALLOWED_PRIVATE_HOSTS` on the GBX service to a comma-separated list of host names or IP addresses:

```env
WEBHOOK_ALLOWED_PRIVATE_HOSTS=webhook-receiver
```

Only list destinations you trust.

## Webhooks or the API?

Webhooks tell you when something happens. If you want to ask questions or change things, for example to kick a player or queue a map, use the [public API](/guides/integrations/public-api).
