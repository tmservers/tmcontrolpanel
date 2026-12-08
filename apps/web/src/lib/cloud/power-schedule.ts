import { z } from "zod";
import type { CloudServerStatus } from "./types";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const powerWindowSchema = z
  .object({
    // 0 is Sunday, like Date.getDay()
    day: z.number().int().min(0).max(6),
    start: z.string().regex(TIME, "Use HH:MM"),
    stop: z.string().regex(TIME, "Use HH:MM"),
  })
  .refine((w) => w.start !== w.stop, {
    message: "Start and stop must differ",
    path: ["stop"],
  });
export type PowerWindow = z.infer<typeof powerWindowSchema>;

function validTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export const MIN_IDLE_STOP_MINUTES = 15;

export const cloudPowerScheduleSchema = z.object({
  enabled: z.boolean(),
  timezone: z
    .string()
    .min(1)
    .max(64)
    .refine(validTimezone, "Unknown time zone"),
  windows: z.array(powerWindowSchema).max(28),
  // 0 turns idle auto-stop off
  idleStopMinutes: z
    .number({ invalid_type_error: "Enter a number of minutes, or 0" })
    .int()
    .refine(
      (m) => m === 0 || (m >= MIN_IDLE_STOP_MINUTES && m <= 1440),
      `Use 0 to turn this off, or ${MIN_IDLE_STOP_MINUTES} to 1440`,
    ),
});
export type CloudPowerScheduleInput = z.infer<typeof cloudPowerScheduleSchema>;

const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Weekday (0 = Sunday) and minute of the day in the given time zone
export function localTime(
  now: Date,
  timezone: string,
): { day: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return {
    day: WEEKDAYS.indexOf(get("weekday") ?? "Sun"),
    minute: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

// A window whose stop is before its start runs past midnight into the next day
export function inPowerWindow(
  windows: PowerWindow[],
  timezone: string,
  now: Date,
): boolean {
  const { day, minute } = localTime(now, timezone);
  return windows.some((w) => {
    const start = minutes(w.start);
    const stop = minutes(w.stop);
    if (stop > start) return w.day === day && minute >= start && minute < stop;
    return (
      (w.day === day && minute >= start) ||
      ((w.day + 1) % 7 === day && minute < stop)
    );
  });
}

export type PlayerActivity = "busy" | "idle" | "unknown";

export interface PowerDecisionInput {
  enabled: boolean;
  timezone: string;
  windows: PowerWindow[];
  idleStopMinutes: number;
  scheduleState: string | null;
  lastActiveAt: Date | null;
  status: CloudServerStatus;
  activity: PlayerActivity;
  now: Date;
}

export interface PowerDecision {
  action: "start" | "stop" | null;
  reason: "schedule" | "idle" | null;
  scheduleState: string | null;
  lastActiveAt: Date | null;
}

// The schedule only acts when its window state changes, so a manual start or stop holds until
// the next boundary. Idle stop never fires while players are online or their count is unknown.
export function decidePower(input: PowerDecisionInput): PowerDecision {
  const { now, status } = input;
  if (!input.enabled) {
    return {
      action: null,
      reason: null,
      scheduleState: null,
      lastActiveAt: null,
    };
  }

  let scheduleState = input.scheduleState;
  if (input.windows.length > 0) {
    const desired = inPowerWindow(input.windows, input.timezone, now)
      ? "on"
      : "off";
    if (desired !== scheduleState) {
      const first = scheduleState === null;
      scheduleState = desired;
      if (!first && desired === "on" && status === "off") {
        return {
          action: "start",
          reason: "schedule",
          scheduleState,
          lastActiveAt: now,
        };
      }
      if (!first && desired === "off" && status === "running") {
        return {
          action: "stop",
          reason: "schedule",
          scheduleState,
          lastActiveAt: null,
        };
      }
    }
  }

  if (status !== "running") {
    return { action: null, reason: null, scheduleState, lastActiveAt: null };
  }
  const keep = (lastActiveAt: Date | null): PowerDecision => ({
    action: null,
    reason: null,
    scheduleState,
    lastActiveAt,
  });
  if (input.idleStopMinutes <= 0) return keep(null);
  // Players online or an unknown count reset the clock; a fresh start gets the full period as grace
  if (input.activity !== "idle" || !input.lastActiveAt) return keep(now);
  const idleMs = now.getTime() - input.lastActiveAt.getTime();
  if (idleMs < input.idleStopMinutes * 60_000) return keep(input.lastActiveAt);
  return { action: "stop", reason: "idle", scheduleState, lastActiveAt: null };
}
