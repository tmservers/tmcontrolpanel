# Health watchdog

The per-server health watchdog checks whether a dedicated server is responsive or stuck. Configure it under **Server → Watchdog**. Checks run every 15 seconds.

## Checks

The watchdog can detect these conditions:

- **GBX ping:** a GBX call does not respond before the configured timeout for the configured number of consecutive checks.
- **Offline duration:** the server remains disconnected for the configured duration.
- **Callback silence:** the server sends no callbacks for the configured duration.
- **Player stall:** players are online and no waypoint, chat, round, or map activity occurs for the configured duration, and the game mode then stops answering a `Maniaplanet.Pause.GetStatus` probe (with the ping timeout, for as many checks in a row as the ping failure count). Idle or AFK players on a server whose mode still answers are not a stall.

Set a duration to `0` to turn that check off. The ping check uses its timeout and consecutive failure settings.

## Actions

Choose one action for an unhealthy server:

- **Notify only:** report the incident through webhooks without attempting recovery.
- **Restart:** restart the Trackmania container using the stack's `restart.sh` over SSH.
- **Power-cycle:** request a Hetzner hard reset of the machine.

Restart and power-cycle currently work only with Hetzner machines and require a linked cloud project and machine. Restart also requires the Trackmania server number on that machine. Only admins of that project can link it.

The GBX service needs `PANEL_INTERNAL_URL` and `PANEL_INTERNAL_TOKEN` to request restart or power-cycle actions. The token must meet the minimum secret length. If either setting is missing, recovery attempts are reported as failed.

## Recovery behavior

Only one recovery runs per server at a time. After each attempt, the delay is `backoffSec` doubled for each subsequent attempt, capped at one hour. The watchdog stops after `maxAttempts` and emits a `watchdog.gave_up` event.

Manually disconnecting a server or choosing **Stop reconnecting** pauses the watchdog; those actions are treated as intentional rather than an outage.

The panel records each recovery in the audit log as `server.watchdog.recover`.

Attempt counts are kept in memory by the worker holding the server. If another worker takes over the server, the new worker starts a fresh count.

## Webhook events

The watchdog emits these events through the server's webhooks. Subscribe to them on the **Webhooks** page:

- `watchdog.unhealthy`: a check found the server unhealthy, with its reason and detail.
- `watchdog.recovering`: a recovery action was attempted, including the attempt number and result.
- `watchdog.recovered`: the server became healthy again, including downtime and attempts.
- `watchdog.gave_up`: the watchdog reached its maximum attempts.
