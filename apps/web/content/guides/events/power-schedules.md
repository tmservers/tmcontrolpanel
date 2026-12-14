---
title: How to start and stop a Trackmania server on a schedule
description: Run your Trackmania server only on match days with EC2 power schedules and idle auto-stop, so you don't pay for compute while nobody is playing.
category: events
order: 2
updated: 2026-12-13
keywords:
  [
    trackmania server schedule,
    start stop trackmania server automatically,
    cheap trackmania server for events,
  ]
related: [run-a-tournament, aws, scheduled-tasks]
---

At the end of this guide your machine starts before your match nights, stops after them, and also stops when it sits empty. This lowers the cost of a server that is only used a few hours a week.

You need:

- A TMControlPanel cloud project with provider **Amazon EC2** and at least one machine in it. See the [AWS guide](/guides/getting-started/aws).
- The admin role on that cloud project, or the permission to manage its servers.

> [!NOTE]
> Schedules and idle stop exist for Amazon EC2 only. Hetzner Cloud, Amazon Lightsail and own VPS machines do not have them. For a one-off match on Hetzner or Lightsail, use match events instead (see below).

## Why EC2

EC2 bills per second while the machine runs. Lightsail charges its plan price whether the machine runs or not, so stopping it saves nothing.

A stopped EC2 machine is not free. You still pay for the Elastic IP (about $3.65 a month) and the 20 GB disk (about $1.60 a month), in us-east-1 and eu-central-1. Prices change, so check them with AWS. Delete machines you no longer need.

A busy server that runs all the time can cost more on EC2 than on Lightsail, because EC2 bills traffic beyond the free allowance. Schedules pay off when the server is off most of the week.

## Set up a schedule

1. Open **Admin > Cloud** and select your project.
2. Open the machine's menu and choose **Schedule**.
3. Make sure **Enabled** is on.
4. Pick the **Time zone** that your match times are in.
5. Choose **Add window**. Set the **Day**, **Start** and **Stop**.
6. Add a window for every match night. You can add up to 28.
7. Choose **Save**.

A stop time at or before the start time ends on the next day. A window on Friday from 20:00 to 01:00 runs into Saturday.

The panel starts the machine when a window opens and stops it when the window closes. The Trackmania servers on it come back by themselves while the machine boots.

### Example: a weekly cup night

For a cup on Friday at 20:00, you might use:

| Day    | Start | Stop  |
| ------ | ----- | ----- |
| Friday | 19:30 | 23:30 |

The early start gives you time to check the server and lets players warm up. The late stop covers overtime.

Schedules are checked once a minute, so a start or stop can be up to a minute late. A boot also takes some time. Start early.

## How manual power actions work

A schedule acts only when a window opens or closes. If you start or stop the machine by hand in between, your choice holds until the next window boundary.

- Need the machine outside a window? Choose **Power on** in the machine's menu.
- Done early? Choose **Power off**.
- A new schedule, or a changed one, takes effect from the next boundary on. It does not switch the machine immediately.

The schedule dialog shows **Stopped by the panel on** with the time, so you can tell a planned stop from a problem.

## Idle auto-stop

**Idle auto-stop (minutes)** stops the machine after it has had no players for that long. Use it on its own for a practice server, or together with windows as a safety net.

- Enter a value from 15 to 1440 minutes. Enter 0 to turn it off.
- Spectators count as players.
- It looks at every panel server that points at the machine's IP, so one busy server keeps the whole machine on.
- It never stops a machine while the player count is unknown.
- A machine that was just started gets the full idle period before idle stop applies.

> [!WARNING]
> A server the panel cannot reach counts as empty, and so does a server an admin disconnected in the panel, even if players are on it. Keep your servers connected during an event, or turn idle stop off for that night.

> [!TIP]
> Do not set the idle time too short for a league. A break between maps or a technical pause with everyone gone could stop the machine. 60 minutes is a comfortable start.

Idle stop does not start the machine again. Use a window or **Power on** for that.

## Stopping is safe for the watchdog

Before the panel stops a machine, it disconnects that machine's servers. The health watchdog therefore does not try to recover them. Starting the machine connects them again. See [keeping servers healthy](/guides/managing/health-watchdog).

## One-off matches: match events

A match event is a server that exists only for one match. The panel creates the machine shortly before the start and deletes it after the end. You pay for those hours only, and there is no disk or IP left over. Match events work in Hetzner, Lightsail and EC2 projects.

Open the cloud project and choose **Match events**. The [tournament guide](/guides/events/run-a-tournament) walks through the setup.

> [!WARNING]
> A match event deletes the whole machine, including replays. Recorded matches stay in the panel.

## Check that it works

1. Create a window that starts a few minutes from now and ends shortly after.
2. Power the machine off by hand before the window starts.
3. Watch it start at the window start and stop at the window end.
4. Check the AWS console to see that the instance is stopped.

The very first state after saving does not switch anything. Wait for a real boundary.

If the machine does not start or stop, check that **Enabled** is on, the time zone is correct and the GBX service is running. The GBX service is what checks schedules.

## Scheduled tasks are something else

Power schedules control the machine. **Scheduled tasks** control the game server itself, for example sending chat messages or changing maps at a time. See [scheduled tasks](/guides/managing/scheduled-tasks).
