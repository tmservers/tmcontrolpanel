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
- **Restart:** update the stack with its `restart.sh` over SSH and restart the Trackmania container.
- **Reboot or reset:** a hard reset on Hetzner, a reboot on Lightsail, and a reboot over SSH on an own VPS.

Restart and reboot need a linked cloud project and machine: the numeric server ID for Hetzner projects, the instance ID (`i-…`) for EC2 projects, and the machine name for Lightsail and own-VPS projects. A machine stopped by an EC2 schedule or idle stop is never recovered. Restart also needs the Trackmania server number on that machine; the first server is 0. Only admins of that project can link it.

When the panel stops a cloud machine on purpose (the power menu, a schedule or idle auto-stop), it disconnects the machine's panel servers so the watchdog stands down, and refuses recovery until the machine is started again.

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
- `watchdog.acknowledged`: an admin acknowledged the ongoing incident, so the watchdog stops recovery attempts and alerts until the server is healthy again.

Every event is also stored for 30 days (whether or not a webhook subscribes) and is available from `GET /api/v1/servers/{serverId}/watchdog/events`. An incident is acknowledged with `POST /api/v1/servers/{serverId}/watchdog/acknowledge`; the incident state lives with the worker that holds the server, so a new owner after a handover starts a fresh incident.
