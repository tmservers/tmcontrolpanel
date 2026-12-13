---
title: How to schedule map changes and messages on a Trackmania server
description: Automate your Trackmania server with scheduled tasks that restart the map, rotate match settings, export backups and post chat messages.
category: managing
order: 5
updated: 2026-12-13
keywords:
  [
    trackmania server automation,
    trackmania map rotation,
    trackmania server restart schedule,
  ]
related: [maps, health-watchdog, snapshots]
---

At the end of this guide your server changes maps and posts messages on its own. You need an **Admin** role on the server, directly or through a group. Loading match settings also needs a match settings file, see [Add and manage maps](/guides/managing/maps).

## What a task can do

| Action              | What happens                                                 |
| ------------------- | ------------------------------------------------------------ |
| Restart map         | Restarts the current map.                                    |
| Load match settings | Loads a match settings file: its map list and mode settings. |
| Save match settings | Saves the current map list and settings to a file.           |
| Send chat message   | Posts a server message of up to 500 characters.              |

There is no action that restarts the dedicated server process. For recovering a stuck server, see [Keep servers healthy](/guides/managing/health-watchdog).

## Create a task

1. Open your server and choose **Scheduled tasks**.
2. Press **Create task**.
3. Enter a **Name**, for example `Nightly restart`.
4. Pick an **Action**. For match settings, enter a **Filename** ending in `.txt`, relative to the server's `UserData/Maps` folder. For a chat message, enter the **Message**.
5. Choose **Cron** or **Interval** under **Schedule**.
6. Leave **Enabled** on and press **Create task**.

### Cron schedules

Use **Cron** for fixed times. Enter a **Cron expression** with five fields: minute, hour, day of month, month and day of week. Then enter a **Timezone** such as `Europe/Amsterdam`. The panel follows daylight saving time.

| Expression     | Runs                    |
| -------------- | ----------------------- |
| `0 5 * * *`    | every day at 05:00      |
| `0 20 * * 5`   | every Friday at 20:00   |
| `*/30 * * * *` | every 30 minutes        |
| `0 0 1 * *`    | on the first of a month |

The form previews the next run, so check it before saving.

### Interval schedules

Use **Interval** to run every so many minutes, from 1 minute to 7 days. The interval counts from when you save or enable the task.

## Examples

### Rotate map packs weekly

1. Build the first map list, then save it on **Game** under **Match Settings** as `weekA.txt`.
2. Build the second one and save it as `weekB.txt`.
3. Create a **Load match settings** task for each. Use the file name `MatchSettings/weekA.txt` or `MatchSettings/weekB.txt` and a cron time for each switch.

Cron cannot express "every other week" directly. Run week A on the 1st and 15th and week B on the 8th and 22nd (`0 4 1,15 * *` and `0 4 8,22 * *`).

### Nightly backup of the map list

Create a **Save match settings** task with the file name `MatchSettings/export-{date}.txt`. `{date}` and `{time}` are replaced with the UTC date and time, so files do not overwrite each other.

### Recurring server message

Create a **Send chat message** task with your Discord invite or rules and an **Interval** of 15 minutes.

## Manage and check tasks

The table shows **Name**, **Action**, **Schedule**, **Enabled**, **Next run** and **Last run**. Toggle **Enabled** to pause a task without losing it. The row menu has **Edit**, **Run now** and **Delete**. **Run now** works only on enabled tasks.

**Last run** shows one of three results:

- **Success**: the action ran.
- **Failed**: something went wrong, for example the dedicated server was not connected. Hover or tap the error text to read it.
- **Missed**: the run was more than 5 minutes late and was skipped. It is not replayed; the task continues at its next time.

Task runs and changes are written to the audit log.

> [!TIP]
> Test a new task with **Run now** during a quiet moment. A **Load match settings** task changes the map list immediately for everyone on the server.
