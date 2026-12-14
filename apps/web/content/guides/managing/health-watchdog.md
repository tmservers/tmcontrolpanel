---
title: How to automatically restart a crashed Trackmania server
description: Use the health watchdog to detect a stuck or offline Trackmania dedicated server, get alerts, and restart the container or machine automatically.
category: managing
order: 6
updated: 2026-12-13
keywords:
  [
    trackmania server crash,
    trackmania server auto restart,
    trackmania server monitoring,
  ]
related: [scheduled-tasks, files, permissions]
---

At the end of this guide the panel notices when your server stops working and either alerts you or recovers it. You need an **Admin** role on the server. Automatic restarts and reboots also need the machine to be managed by the panel, in a cloud project or own VPS project where you are a project admin.

## How it decides a server is unhealthy

The watchdog checks every 15 seconds. It can react to:

- **Ping**: the server stops answering calls, several times in a row.
- **Offline**: the server stays disconnected for too long.
- **Callback silence**: the server sends no events at all.
- **Player stall**: players are online, nothing happens for a long time, and the game mode no longer answers. Idle players on a working server do not count.

## Choose what happens

- **Notify only**: report the problem. Nothing is restarted.
- **Restart the server container**: updates the stack with its restart script over SSH and restarts the Trackmania container.
- **Reboot or reset the machine**: a hard reset on Hetzner, a reboot on Amazon Lightsail, or a reboot over SSH on your own VPS.

> [!TIP]
> Start with **Notify only** for a few days. It shows you how often your server really fails before you let the panel restart things.

## Set it up

1. Open your server and choose **Health watchdog**.
2. Turn on **Enabled**.
3. Pick an **Action**.
4. Adjust the checks.
5. For a restart or reboot, pick the **Cloud project** and the machine (**Hetzner server ID**, or **Machine name** for Lightsail and own VPS). For a container restart, also enter the **Trackmania server number**: the first server on the machine is `0`.
6. Press **Save**.

### The settings

| Field                      | Default | Meaning                                                     |
| -------------------------- | ------- | ----------------------------------------------------------- |
| Ping timeout (seconds)     | 10      | How long to wait for an answer (2 to 60).                   |
| Failed pings               | 3       | Failures in a row before the server counts as unhealthy.    |
| Offline (seconds)          | 180     | How long the server may be unreachable.                     |
| Callback silence (seconds) | 0       | How long the server may send nothing.                       |
| Player stall (seconds)     | 900     | How long players may be idle before the mode is checked.    |
| Maximum attempts           | 3       | How many recovery attempts before it gives up.              |
| Backoff (seconds)          | 120     | Delay between attempts. It doubles each time, up to 1 hour. |

Set a duration to `0` to turn that check off. Otherwise use 60 to 86,400 seconds.

## Get alerts

The watchdog sends events through the server's webhooks. Open **Webhooks**, add a webhook and subscribe to:

- `watchdog.unhealthy`: a problem was found, with the reason.
- `watchdog.recovering`: a restart or reboot was attempted, with the result.
- `watchdog.recovered`: the server is healthy again, with the downtime.
- `watchdog.gave_up`: all attempts failed. Someone needs to look.

Point the webhook at a Discord channel that your admins watch. At least subscribe to `watchdog.gave_up`.

## When the watchdog stays quiet

The watchdog treats some stops as intentional:

- You disconnect the server, or choose **Stop reconnecting**.
- You stop the machine from the panel, or a schedule or idle auto-stop stops it.

It starts watching again after the server or machine is brought back.

## Self-hosted panels

Restart and reboot actions need `PANEL_INTERNAL_URL` and `PANEL_INTERNAL_TOKEN` set on the game service. Without them, recovery attempts are reported as failed. Alerts still work. See [the watchdog documentation](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/health-watchdog.md).

## If a server keeps failing

A restart only hides the cause. Check the last changes first: a new plugin, a new mode script or a broken map. Restore an earlier [snapshot](/guides/managing/snapshots) if the trouble started after a change.
