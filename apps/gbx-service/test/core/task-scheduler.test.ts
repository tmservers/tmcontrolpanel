import { describe, expect, it, vi } from "vitest";
import type {
  ScheduledTaskRecord,
  ScheduledTaskRepository,
  ScheduledTaskRunRecord,
} from "../../src/core/ports";
import { TaskScheduler } from "../../src/core/server/task-scheduler";
import { FakeClock, flush } from "../fakes/clock";
import { silentLogger } from "../fakes/logger";

const startAt = new Date("2026-01-10T10:00:00.000Z");

function task(
  overrides: Partial<ScheduledTaskRecord> = {},
): ScheduledTaskRecord {
  return {
    id: "task-1",
    serverId: "server-1",
    name: "Scheduled",
    type: "restartMap",
    params: {},
    cron: null,
    intervalMinutes: 15,
    timezone: "UTC",
    nextRunAt: new Date(startAt),
    ...overrides,
  };
}

class MemoryTasks implements ScheduledTaskRepository {
  rows: ScheduledTaskRecord[];
  runs: ScheduledTaskRunRecord[] = [];
  rejectNextClaim = false;

  constructor(rows: ScheduledTaskRecord[]) {
    this.rows = rows;
  }
  async listEnabled(serverId: string) {
    return this.rows.filter((row) => row.serverId === serverId);
  }
  async claim(taskId: string, expected: Date | null, next: Date | null) {
    if (this.rejectNextClaim) {
      this.rejectNextClaim = false;
      const row = this.rows.find((item) => item.id === taskId)!;
      row.nextRunAt = new Date(
        (expected?.getTime() ?? startAt.getTime()) + 60_000,
      );
      return false;
    }
    const row = this.rows.find((item) => item.id === taskId);
    if (
      !row ||
      (row.nextRunAt?.getTime() ?? null) !== (expected?.getTime() ?? null)
    )
      return false;
    row.nextRunAt = next;
    return true;
  }
  async recordRun(run: ScheduledTaskRunRecord) {
    this.runs.push(run);
  }
}

function setup(
  rows: ScheduledTaskRecord[],
  options: {
    now?: number;
    graceMs?: number;
    resyncMs?: number;
    tasks?: MemoryTasks;
    execute?: (scheduledFor: Date) => Promise<Record<string, unknown> | null>;
    onRun?: (event: any) => void | Promise<void>;
  } = {},
) {
  const clock = new FakeClock();
  const base = options.now ?? startAt.getTime();
  const offset = base - clock.now();
  const originalNow = clock.now.bind(clock);
  vi.spyOn(clock, "now").mockImplementation(() => originalNow() + offset);
  const tasks = options.tasks ?? new MemoryTasks(rows);
  const execute = vi.fn(async (action: any, scheduledFor: Date) =>
    options.execute ? options.execute(scheduledFor) : { action: action.type },
  );
  const scheduler = new TaskScheduler({
    serverId: "server-1",
    tasks,
    clock,
    log: silentLogger,
    execute,
    onRun: options.onRun,
    graceMs: options.graceMs,
    resyncMs: options.resyncMs,
  });
  return { clock, tasks, execute, scheduler };
}

describe("TaskScheduler", () => {
  it("initializes a null nextRunAt by claiming the next occurrence without execution", async () => {
    const item = task({ nextRunAt: null });
    const { scheduler, tasks, execute } = setup([item]);
    scheduler.start();
    await flush();
    expect(item.nextRunAt?.toISOString()).toBe("2026-01-10T10:15:00.000Z");
    expect(execute).not.toHaveBeenCalled();
    expect(tasks.runs).toHaveLength(0);
    scheduler.stop();
  });

  it("runs a due task once and reports its outcome through the hook", async () => {
    const hook = vi.fn();
    const { scheduler, tasks, execute } = setup([task()], { onRun: hook });
    scheduler.start();
    await flush();
    expect(execute).toHaveBeenCalledTimes(1);
    expect(tasks.runs[0]).toMatchObject({
      status: "success",
      details: { action: "restartMap" },
      error: null,
    });
    expect(tasks.rows[0].nextRunAt?.toISOString()).toBe(
      "2026-01-10T10:15:00.000Z",
    );
    expect(hook).toHaveBeenCalledWith(
      expect.objectContaining({
        scheduledFor: "2026-01-10T10:00:00.000Z",
        startedAt: "2026-01-10T10:00:00.000Z",
        status: "success",
      }),
    );
    scheduler.stop();
  });

  it("records executor failures and contains hook failures", async () => {
    const { scheduler, tasks } = setup([task()], {
      execute: async () => {
        throw new Error("executor broke");
      },
      onRun: async () => {
        throw new Error("hook broke");
      },
    });
    scheduler.start();
    await flush();
    expect(tasks.runs[0]).toMatchObject({
      status: "failed",
      error: "executor broke",
    });
    scheduler.stop();
  });

  it("marks overdue work missed and advances its interval rhythm", async () => {
    const item = task();
    const { scheduler, tasks, execute } = setup([item], {
      now: startAt.getTime() + 47 * 60_000,
      graceMs: 5 * 60_000,
    });
    scheduler.start();
    await flush();
    expect(tasks.runs[0]).toMatchObject({ status: "missed" });
    expect(execute).not.toHaveBeenCalled();
    expect(item.nextRunAt?.toISOString()).toBe("2026-01-10T11:00:00.000Z");
    scheduler.stop();
  });

  it("does not execute or record when another worker wins the claim", async () => {
    const tasks = new MemoryTasks([task()]);
    tasks.rejectNextClaim = true;
    const { scheduler, execute } = setup(tasks.rows, { tasks });
    scheduler.start();
    await flush();
    expect(execute).not.toHaveBeenCalled();
    expect(tasks.runs).toHaveLength(0);
    scheduler.stop();
  });

  it("executes a shared occurrence exactly once across overlapping schedulers", async () => {
    const tasks = new MemoryTasks([task()]);
    const first = setup(tasks.rows, { tasks });
    const second = setup(tasks.rows, { tasks });
    first.scheduler.start();
    second.scheduler.start();
    await flush();
    expect(
      first.execute.mock.calls.length + second.execute.mock.calls.length,
    ).toBe(1);
    expect(tasks.runs).toHaveLength(1);
    first.scheduler.stop();
    second.scheduler.stop();
  });

  it("fails invalid task configuration", async () => {
    const { scheduler, tasks, execute } = setup([
      task({ params: { unexpected: true } }),
    ]);
    scheduler.start();
    await flush();
    expect(tasks.runs[0]).toMatchObject({
      status: "failed",
      error: "Invalid task configuration",
    });
    expect(execute).not.toHaveBeenCalled();
    scheduler.stop();
  });

  it("stops timer activity and coalesces refreshes during a running tick", async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { scheduler, tasks, clock } = setup([task()], {
      execute: async () => {
        await pending;
        return {};
      },
    });
    scheduler.start();
    const first = scheduler.refresh();
    await flush();
    const again = scheduler.refresh();
    expect(tasks.runs).toHaveLength(0);
    release();
    await Promise.all([first, again]);
    await flush();
    expect(tasks.runs).toHaveLength(1);
    scheduler.stop();
    expect(clock.pendingTimers()).toBe(0);
    scheduler.start();
    await flush();
    expect(tasks.runs).toHaveLength(1);
  });

  it("schedules the earliest task time, capped by the resync interval", async () => {
    const first = task({ nextRunAt: new Date(startAt.getTime() + 90_000) });
    const second = task({
      id: "task-2",
      nextRunAt: new Date(startAt.getTime() + 30_000),
    });
    const { scheduler, clock } = setup([first, second], { resyncMs: 20_000 });
    scheduler.start();
    await flush();
    expect(clock.pendingTimers()).toBe(1);
    scheduler.stop();

    const { scheduler: capped, clock: cappedClock } = setup([first], {
      resyncMs: 20_000,
    });
    capped.start();
    await flush();
    await cappedClock.advance(19_999);
    expect(cappedClock.pendingTimers()).toBe(1);
    capped.stop();
  });
});
