import {
  SCHEDULED_TASK_GRACE_MS,
  nextOccurrence,
  nextOccurrenceAfter,
  scheduleFromColumns,
  scheduledTaskActionSchema,
  type ScheduledTaskAction,
  type ScheduledTaskRunEvent,
  type ScheduledTaskStatus,
  type ScheduledTaskType,
} from "@tmcontrolpanel/shared";
import { errorMessage } from "../errors";
import type { Logger } from "../logger";
import type {
  Clock,
  ScheduledTaskRecord,
  ScheduledTaskRepository,
} from "../ports";

export interface TaskSchedulerOptions {
  serverId: string;
  tasks: ScheduledTaskRepository;
  clock: Clock;
  log: Logger;
  execute: (
    action: ScheduledTaskAction,
    scheduledFor: Date,
  ) => Promise<Record<string, unknown> | null>;
  // Hook point for task-run events (webhooks, notifications); failures are only logged
  onRun?: (event: ScheduledTaskRunEvent) => void | Promise<void>;
  graceMs?: number;
  // Tasks are re-read at least this often, so edits made while no event arrived still apply
  resyncMs?: number;
}

// Runs one server's scheduled tasks. It lives inside the server's runtime, so only the worker
// holding the lease runs it; the nextRunAt compare-and-set makes each occurrence fire at most once
// even while a lease changes hands.
export class TaskScheduler {
  private readonly graceMs: number;
  private readonly resyncMs: number;
  private timer: unknown = null;
  private stopped = true;
  private ticking: Promise<void> | null = null;
  private again = false;

  constructor(private readonly options: TaskSchedulerOptions) {
    this.graceMs = options.graceMs ?? SCHEDULED_TASK_GRACE_MS;
    this.resyncMs = options.resyncMs ?? 60_000;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    void this.refresh();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimer();
  }

  // Re-reads the tasks now, e.g. after the panel changed them
  refresh(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (this.ticking) {
      this.again = true;
      return this.ticking;
    }
    this.clearTimer();
    this.ticking = this.tick().finally(() => {
      this.ticking = null;
      if (this.again && !this.stopped) {
        this.again = false;
        void this.refresh();
      }
    });
    return this.ticking;
  }

  private clearTimer() {
    if (this.timer) this.options.clock.clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(dueAt: number) {
    if (this.stopped) return;
    const { clock } = this.options;
    const delay = Math.min(Math.max(dueAt - clock.now(), 0), this.resyncMs);
    this.clearTimer();
    this.timer = clock.setTimeout(() => {
      this.timer = null;
      void this.refresh();
    }, delay);
  }

  private async tick(): Promise<void> {
    const { tasks, serverId, log } = this.options;
    let earliest = Infinity;
    try {
      const list = await tasks.listEnabled(serverId);
      for (const task of list) {
        if (this.stopped) return;
        const next = await this.process(task).catch((error) => {
          log.warn(
            { err: errorMessage(error), taskId: task.id },
            "Scheduled task check failed",
          );
          return null;
        });
        if (next !== null) earliest = Math.min(earliest, next);
      }
    } catch (error) {
      log.warn({ err: errorMessage(error) }, "Could not load scheduled tasks");
    }
    this.schedule(earliest);
  }

  // Returns when the task is next due, or null when it isn't
  private async process(task: ScheduledTaskRecord): Promise<number | null> {
    const { tasks, clock } = this.options;
    const schedule = scheduleFromColumns(task);
    if (!schedule) return null;
    const now = new Date(clock.now());

    if (!task.nextRunAt) {
      const next = nextOccurrence(schedule, now);
      await tasks.claim(task.id, null, next);
      return next?.getTime() ?? null;
    }
    if (task.nextRunAt > now) return task.nextRunAt.getTime();

    const due = task.nextRunAt;
    const next = nextOccurrenceAfter(schedule, due, now);
    // Lost the race (an edit, or the previous owner during a handover): the next pass re-reads it
    if (!(await tasks.claim(task.id, due, next))) return null;

    const late = now.getTime() - due.getTime();
    if (late > this.graceMs) {
      await this.finish(task, due, now, "missed", {
        error: `Skipped: ${Math.round(late / 60_000)} min late, the server had no active controller at the time`,
      });
    } else {
      await this.run(task, due);
    }
    return next?.getTime() ?? null;
  }

  private async run(task: ScheduledTaskRecord, due: Date): Promise<void> {
    const { clock, execute, log } = this.options;
    const startedAt = new Date(clock.now());
    const action = scheduledTaskActionSchema.safeParse({
      type: task.type,
      params: task.params,
    });
    if (!action.success) {
      await this.finish(task, due, startedAt, "failed", {
        error: "Invalid task configuration",
      });
      return;
    }
    try {
      const details = await execute(action.data, due);
      log.info({ taskId: task.id, type: task.type }, "Scheduled task ran");
      await this.finish(task, due, startedAt, "success", { details });
    } catch (error) {
      log.warn(
        { taskId: task.id, type: task.type, err: errorMessage(error) },
        "Scheduled task failed",
      );
      await this.finish(task, due, startedAt, "failed", {
        error: errorMessage(error),
      });
    }
  }

  private async finish(
    task: ScheduledTaskRecord,
    scheduledFor: Date,
    startedAt: Date,
    status: ScheduledTaskStatus,
    outcome: { error?: string; details?: Record<string, unknown> | null },
  ): Promise<void> {
    const { tasks, clock, log, onRun } = this.options;
    const run = {
      taskId: task.id,
      serverId: task.serverId,
      name: task.name,
      type: task.type,
      status,
      scheduledFor,
      startedAt,
      durationMs: Math.max(0, clock.now() - startedAt.getTime()),
      error: outcome.error ?? null,
      details: outcome.details ?? null,
    };
    try {
      await tasks.recordRun(run);
    } catch (error) {
      log.warn(
        { err: errorMessage(error), taskId: task.id },
        "Could not record scheduled task run",
      );
    }
    if (!onRun) return;
    try {
      await onRun({
        ...run,
        type: run.type as ScheduledTaskType,
        scheduledFor: scheduledFor.toISOString(),
        startedAt: startedAt.toISOString(),
      });
    } catch (error) {
      log.warn(
        { err: errorMessage(error), taskId: task.id },
        "Scheduled task run hook failed",
      );
    }
  }
}
