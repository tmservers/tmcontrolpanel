# Outbound webhooks

Webhooks send server events to Discord or an HTTP endpoint. Configure them per server or server group under **Webhooks**; server/group admins can add endpoints, choose events, and enable or disable delivery. Discord targets receive embeds. Generic targets receive signed JSON. Configuration changes apply within about 30 seconds.

Webhooks can also be managed through the [public API](public-api.md#webhooks) with a key holding `webhooks:read` or `webhooks:write`. Tools such as the Discord bot use this to register a generic webhook pointing at themselves and render the events in their own way.

## Events

| Event                         | Data                                                                                                                                                                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server.connected`            | `{}`                                                                                                                                                                                                                                         |
| `server.disconnected`         | Optional `reason`                                                                                                                                                                                                                            |
| `match.started`               | `mode`, `mapUid`, `mapName`                                                                                                                                                                                                                  |
| `match.finished`              | `mode`, `mapUid`, `mapName`, `useTeams`, `winnerTeam`, `winnerPlayer`, `standings[]` (`rank`, `login`, `name`, `points`, `bestTime`), `teams[]` (`id`, `name`, `points`)                                                                     |
| `map.changed`                 | `mapUid`, `mapName`, `previousMapUid`, `previousMapName` (null when the worker has not seen a map since it took over the server). Restarting the same map sends nothing                                                                      |
| `record.new`                  | `mapUid`, `mapName`, `login`, `name`, `time`, `previousTime`, `previousLogin`                                                                                                                                                                |
| `player.kicked`               | `login`, optional `reason`                                                                                                                                                                                                                   |
| `player.banned`               | `login`, optional `reason`, `blacklisted`                                                                                                                                                                                                    |
| `plugin.crashed`              | `plugin`, `error`                                                                                                                                                                                                                            |
| `plugin.disabled`             | `plugin`, `reason`                                                                                                                                                                                                                           |
| `watchdog.unhealthy`          | `reason`, `detail`                                                                                                                                                                                                                           |
| `watchdog.recovering`         | `action`, `reason`, `attempt`, `maxAttempts`, `ok`, optional `error`                                                                                                                                                                         |
| `watchdog.recovered`          | `attempts`, `downtimeMs`                                                                                                                                                                                                                     |
| `watchdog.acknowledged`       | `reason`, `attempts`                                                                                                                                                                                                                         |
| `watchdog.gave_up`            | `reason`, `attempts`                                                                                                                                                                                                                         |
| `scheduled_task.failed`       | `taskId`, `name`, `type`, `error`, `scheduledFor`, `durationMs`. Only runs that failed; runs skipped after an outage (missed) and successful runs send nothing                                                                               |
| `cloud.machine.state_changed` | `machineId`, `machineName`, `action` (`on`, `off`, `reboot`), `previousStatus`, `status` (`starting` or `stopping`, the state the machine is moving to), `source` (`panel` for the panel and the public API, `schedule` for power schedules) |

### Cloud machine events

Cloud projects have no webhook target of their own, so `cloud.machine.state_changed` is delivered through the panel servers linked to the machine, matched by the machine's public IP. Each linked server sends one event, to its own webhooks and those of its groups, with that server in the payload's `server` field. A machine without a linked server notifies nobody. The event is published after the provider accepted the action, and a failed publish never fails the power action. Provider status changes that happen outside the panel are not reported.

### Secret rotation and client-managed webhooks

A generic webhook's signing secret can be replaced from the panel or with `POST …/webhooks/{webhookId}/rotate-secret` in the [public API](public-api.md#webhooks). The new secret is shown once and the old one stops working immediately, so deploy the new secret to the receiver first or accept both for a short time.

Webhooks created through an OAuth grant remember that grant. Revoking the grant, including by token reuse, soft deletes exactly the webhooks it created and disables them, and writes an audit entry per webhook. Another grant of the same client, and webhooks made in the panel, are untouched.

## Generic payload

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

## Headers and signature

| Header             | Meaning                                         |
| ------------------ | ----------------------------------------------- |
| `content-type`     | `application/json`                              |
| `user-agent`       | `TMControlPanel-Webhooks`                       |
| `x-tmcp-event`     | Event type                                      |
| `x-tmcp-delivery`  | Delivery identifier                             |
| `x-tmcp-timestamp` | Unix timestamp in seconds                       |
| `x-tmcp-signature` | `sha256=` followed by lowercase hex HMAC-SHA256 |

Generic webhooks include a signature only when a secret is configured. The HMAC input is the timestamp, a dot, and the exact raw request body. Reject timestamps more than five minutes from your current time, and compare signatures in constant time.

```js
import { createHmac, timingSafeEqual } from "node:crypto";

function verify(secret, timestamp, signature, rawBody) {
  const ts = Number(timestamp);
  if (!Number.isInteger(ts) || Math.abs(Date.now() / 1000 - ts) > 300)
    return false;
  const expected = Buffer.from(
    "sha256=" +
      createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex"),
  );
  const actual = Buffer.from(signature ?? "");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
```

```python
import hashlib, hmac, time

def verify(secret: bytes, timestamp: str, signature: str, raw_body: bytes) -> bool:
    try:
        ts = int(timestamp)
    except (TypeError, ValueError):
        return False
    if abs(time.time() - ts) > 300:
        return False
    expected = "sha256=" + hmac.new(secret, str(ts).encode() + b"." + raw_body,
                                    hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature or "")
```

## Delivery behavior

Requests time out after 10 seconds. A 2xx response succeeds. HTTP 408, 429, and 5xx responses retry; 429 honors a Discord `retry_after` value when present. Other 4xx responses do not retry. Network errors retry, except requests blocked by private-address protection. There are at most five attempts: initially, then after 30 seconds, 2 minutes, 10 minutes, and 30 minutes. Redirects are not followed.

The delivery log shows attempts, response status, duration, and errors. Logs are retained for seven days. Test deliveries are not logged or retried.

## Network access

Private and loopback addresses are blocked by default to reduce SSRF risk. To allow a private receiver, set `WEBHOOK_ALLOWED_PRIVATE_HOSTS` on the GBX service to a comma-separated list of hostnames or IP addresses. Use `*` to allow all private hosts. For example, a receiver in the same Docker network can be allowed by its service hostname, such as `webhook-receiver`. Restrict this list to trusted destinations.

Only the worker holding a server's lease sends that server's events. Connect and disconnect events are emitted only for a real connection state change, so worker handovers stay silent. A full service shutdown is not announced.

## For developers

GBX code emits through `PanelEventEmitter.emit(serverId, serverName, type, data)` (also exposed as `ServerRuntime.emitPanelEvent`). The web app and other processes use `gbxService.emitEvent(serverId, { type, data })`, which reaches the owning worker through `POST /internal/servers/:id/events`. Add event types to `WEBHOOK_EVENTS`, `WebhookEventData`, and `WEBHOOK_EVENT_DESCRIPTIONS`.
