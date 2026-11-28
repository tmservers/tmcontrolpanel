import { Cron } from "croner";
import { z } from "zod";

export const SCHEDULED_TASK_TYPES = [
  "restartMap",
  "loadMatchSettings",
  "saveMatchSettings",
  "chatMessage",
] as const;

export type ScheduledTaskType = (typeof SCHEDULED_TASK_TYPES)[number];

export const SCHEDULED_TASK_STATUSES = ["success", "failed", "missed"] as const;
export type ScheduledTaskStatus = (typeof SCHEDULED_TASK_STATUSES)[number];

// A run that is this late (no worker held the server, or it was down) is skipped, not replayed
export const SCHEDULED_TASK_GRACE_MS = 5 * 60_000;

export const MAX_INTERVAL_MINUTES = 7 * 24 * 60;

// Paths are relative to the server's UserData/Maps folder, like the panel's matchsettings form
const matchSettingsFile = z
  .string()
  .trim()
  .min(1, "Filename is required")
  .max(255)
  .regex(/\.txt$/i, "Must be a .txt matchsettings file")
  .refine(
    (name) => !name.split(/[\\/]/).includes("..") && !/^[\\/]/.test(name),
    "Must be a relative path inside the Maps folder",
  );

export const scheduledTaskActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("restartMap"), params: z.object({}).strict() }),
  z.object({
    type: z.literal("loadMatchSettings"),
    params: z.object({ filename: matchSettingsFile }).strict(),
  }),
  z.object({
    type: z.literal("saveMatchSettings"),
    // {date} and {time} are filled in when the task runs, so nightly exports don't overwrite
    params: z.object({ filename: matchSettingsFile }).strict(),
  }),
  z.object({
    type: z.literal("chatMessage"),
    params: z.object({ message: z.string().trim().min(1).max(500) }).strict(),
  }),
]);

export type ScheduledTaskAction = z.infer<typeof scheduledTaskActionSchema>;

export function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

function cronError(cron: string): string | null {
  if (cron.trim().split(/\s+/).length !== 5) {
    return "Use 5 fields: minute hour day-of-month month day-of-week";
  }
  try {
    new Cron(cron.trim(), { paused: true });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Invalid cron expression";
  }
}

export const scheduledTaskScheduleSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("cron"),
    cron: z
      .string()
      .trim()
      .max(100)
      .superRefine((cron, ctx) => {
        const message = cronError(cron);
        if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, message });
      }),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine(isValidTimezone, "Unknown timezone"),
  }),
  z.object({
    kind: z.literal("interval"),
    minutes: z.number().int().min(1).max(MAX_INTERVAL_MINUTES),
  }),
]);

export type ScheduledTaskSchedule = z.infer<typeof scheduledTaskScheduleSchema>;

// How a schedule is stored on the scheduled_tasks row
export interface ScheduleColumns {
  cron: string | null;
  intervalMinutes: number | null;
  timezone: string;
}

export function scheduleToColumns(
  schedule: ScheduledTaskSchedule,
): ScheduleColumns {
  return schedule.kind === "cron"
    ? {
        cron: schedule.cron,
        intervalMinutes: null,
        timezone: schedule.timezone,
      }
    : { cron: null, intervalMinutes: schedule.minutes, timezone: "UTC" };
}

export function scheduleFromColumns(
  columns: ScheduleColumns,
): ScheduledTaskSchedule | null {
  if (columns.cron) {
    return { kind: "cron", cron: columns.cron, timezone: columns.timezone };
  }
  if (columns.intervalMinutes && columns.intervalMinutes > 0) {
    return { kind: "interval", minutes: columns.intervalMinutes };
  }
  return null;
}

// First occurrence strictly after `after`; null when the schedule can never fire again
export function nextOccurrence(
  schedule: ScheduledTaskSchedule,
  after: Date,
): Date | null {
  if (schedule.kind === "interval") {
    return new Date(after.getTime() + schedule.minutes * 60_000);
  }
  try {
    return new Cron(schedule.cron, {
      paused: true,
      timezone: schedule.timezone,
    }).nextRun(after);
  } catch {
    return null;
  }
}

// Next occurrence after `now`, stepping from `from` so intervals keep their rhythm after a gap
export function nextOccurrenceAfter(
  schedule: ScheduledTaskSchedule,
  from: Date,
  now: Date,
): Date | null {
  if (schedule.kind === "interval") {
    const step = schedule.minutes * 60_000;
    const behind = now.getTime() - from.getTime();
    const steps = behind < 0 ? 1 : Math.floor(behind / step) + 1;
    return new Date(from.getTime() + steps * step);
  }
  return nextOccurrence(schedule, now);
}

// Fills {date} (YYYY-MM-DD) and {time} (HHmm) in UTC into an export filename
export function expandExportFilename(filename: string, at: Date): string {
  const iso = at.toISOString();
  return filename
    .replaceAll("{date}", iso.slice(0, 10))
    .replaceAll("{time}", iso.slice(11, 16).replace(":", ""));
}

// Payload of a finished run; the hook point for task-run events (webhooks, notifications)
export interface ScheduledTaskRunEvent {
  taskId: string;
  serverId: string;
  name: string;
  type: ScheduledTaskType;
  status: ScheduledTaskStatus;
  scheduledFor: string;
  startedAt: string;
  durationMs: number;
  error: string | null;
  details: Record<string, unknown> | null;
}
