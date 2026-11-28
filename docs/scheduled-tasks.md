# Scheduled tasks

Server admins (direct or through a group) can schedule recurring actions for a server under **Server → Scheduled tasks**.

## Actions

| Action               | What it does                                                                                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Restart map          | Calls `RestartMap` on the dedicated server.                                                                                                                          |
| Load matchsettings   | Loads a matchsettings file (map pool and mode settings), the same way as the Game page.                                                                              |
| Export matchsettings | Saves the current map list and settings with `SaveMatchSettings`. `{date}` and `{time}` (UTC) in the filename are filled in, e.g. `MatchSettings/export-{date}.txt`. |
| Chat announcement    | Sends a server chat message.                                                                                                                                         |

Filenames are relative to the server's `UserData/Maps` folder.

## Schedules

- **Cron:** five fields (`minute hour day-of-month month day-of-week`) evaluated in the chosen IANA timezone, so `0 5 * * *` in `Europe/Amsterdam` runs at 05:00 local time across DST changes.
- **Interval:** every N minutes (1 minute to 7 days), counted from when the task was saved or enabled.

## How runs work

Tasks run in the GBX service, inside the runtime of the worker that holds the server's Redis lease. Before running, the worker moves the task's `nextRunAt` forward with a compare-and-set, so an occurrence runs at most once, even while a lease changes hands between workers.

- **Missed runs:** a run that is more than 5 minutes late is skipped and recorded as `missed`, for example when no worker held the server. Only one entry is written however many occurrences were missed, and the schedule continues from the next future occurrence.
- **Offline server:** if the dedicated server isn't connected when a task is due, the run is recorded as `failed`.
- **Edits:** saving, enabling or "Run now" notifies the owning worker through the `server.tasks.updated` lifecycle event. Workers also re-read tasks every minute.

Every run writes a `server.scheduled-tasks.run` audit entry with the status, the duration and any error. Creating, editing, enabling, disabling, deleting and running a task now are audited too.

## Extending

`RuntimeDependencies.onTaskRun` in `apps/gbx-service/src/core/server/server-runtime.ts` receives a `ScheduledTaskRunEvent` (from `@tmcontrolpanel/shared`) after every run. It's the hook point for outgoing events such as webhooks. To add a new action, extend `scheduledTaskActionSchema` and handle it in `apps/gbx-service/src/core/server/scheduled-actions.ts`.
