import { describe, expect, it } from "vitest";
import {
  MAX_INTERVAL_MINUTES,
  expandExportFilename,
  nextOccurrence,
  nextOccurrenceAfter,
  scheduleFromColumns,
  scheduleToColumns,
  scheduledTaskActionSchema,
  scheduledTaskScheduleSchema,
} from "../src/scheduled-tasks";

describe("scheduledTaskScheduleSchema", () => {
  it("accepts valid cron and interval schedules", () => {
    expect(
      scheduledTaskScheduleSchema.safeParse({
        kind: "cron",
        cron: "0 5 * * *",
        timezone: "Europe/Amsterdam",
      }).success,
    ).toBe(true);
    expect(
      scheduledTaskScheduleSchema.safeParse({ kind: "interval", minutes: 1 })
        .success,
    ).toBe(true);
    expect(
      scheduledTaskScheduleSchema.safeParse({
        kind: "interval",
        minutes: MAX_INTERVAL_MINUTES,
      }).success,
    ).toBe(true);
  });

  it("rejects invalid cron, timezone, and interval values", () => {
    for (const cron of ["0 5 * * * *", "garbage"]) {
      expect(
        scheduledTaskScheduleSchema.safeParse({
          kind: "cron",
          cron,
          timezone: "Europe/Amsterdam",
        }).success,
      ).toBe(false);
    }
    expect(
      scheduledTaskScheduleSchema.safeParse({
        kind: "cron",
        cron: "0 5 * * *",
        timezone: "Mars/Olympus",
      }).success,
    ).toBe(false);
    for (const minutes of [0, 1.5, MAX_INTERVAL_MINUTES + 1]) {
      expect(
        scheduledTaskScheduleSchema.safeParse({ kind: "interval", minutes })
          .success,
      ).toBe(false);
    }
  });
});

describe("scheduledTaskActionSchema", () => {
  it("accepts each action type and rejects extra params", () => {
    const valid = [
      { type: "restartMap", params: {} },
      { type: "loadMatchSettings", params: { filename: "cup.txt" } },
      {
        type: "saveMatchSettings",
        params: { filename: "exports/{date}-{time}.txt" },
      },
      { type: "chatMessage", params: { message: "hello" } },
    ];
    for (const action of valid)
      expect(scheduledTaskActionSchema.safeParse(action).success).toBe(true);
    expect(
      scheduledTaskActionSchema.safeParse({
        type: "restartMap",
        params: { extra: 1 },
      }).success,
    ).toBe(false);
    expect(
      scheduledTaskActionSchema.safeParse({
        type: "chatMessage",
        params: { message: "hello", extra: 1 },
      }).success,
    ).toBe(false);
  });

  it("validates matchsettings filenames and trimmed chat messages", () => {
    for (const filename of ["file", "../x.txt", "/abs.txt"]) {
      expect(
        scheduledTaskActionSchema.safeParse({
          type: "loadMatchSettings",
          params: { filename },
        }).success,
      ).toBe(false);
    }
    expect(
      scheduledTaskActionSchema.parse({
        type: "loadMatchSettings",
        params: { filename: " cup.TXT " },
      }).params,
    ).toEqual({ filename: "cup.TXT" });
    expect(
      scheduledTaskActionSchema.parse({
        type: "chatMessage",
        params: { message: " hello " },
      }).params,
    ).toEqual({ message: "hello" });
    for (const message of ["   ", "x".repeat(501)]) {
      expect(
        scheduledTaskActionSchema.safeParse({
          type: "chatMessage",
          params: { message },
        }).success,
      ).toBe(false);
    }
  });
});

describe("schedule occurrence helpers", () => {
  const daily = {
    kind: "cron" as const,
    cron: "0 5 * * *",
    timezone: "Europe/Amsterdam",
  };

  it("calculates daily cron occurrences across standard and summer time", () => {
    expect(
      nextOccurrence(daily, new Date("2026-01-10T12:00:00Z"))?.toISOString(),
    ).toBe("2026-01-11T04:00:00.000Z");
    expect(
      nextOccurrence(daily, new Date("2026-07-10T12:00:00Z"))?.toISOString(),
    ).toBe("2026-07-11T03:00:00.000Z");
    expect(
      nextOccurrence(daily, new Date("2026-01-11T04:00:00Z"))?.toISOString(),
    ).toBe("2026-01-12T04:00:00.000Z");
  });

  it("adds interval minutes and preserves interval rhythm", () => {
    const interval = { kind: "interval" as const, minutes: 15 };
    expect(
      nextOccurrence(interval, new Date("2026-01-10T10:00:00Z"))?.toISOString(),
    ).toBe("2026-01-10T10:15:00.000Z");
    expect(
      nextOccurrenceAfter(
        interval,
        new Date("2026-01-10T10:00:00Z"),
        new Date("2026-01-10T10:37:00Z"),
      )?.toISOString(),
    ).toBe("2026-01-10T10:45:00.000Z");
    expect(
      nextOccurrenceAfter(
        interval,
        new Date("2026-01-10T10:00:00Z"),
        new Date("2026-01-10T09:00:00Z"),
      )?.toISOString(),
    ).toBe("2026-01-10T10:15:00.000Z");
  });

  it("uses now rather than from for cron schedules", () => {
    expect(
      nextOccurrenceAfter(
        daily,
        new Date("2026-01-01T00:00:00Z"),
        new Date("2026-01-10T12:00:00Z"),
      )?.toISOString(),
    ).toBe("2026-01-11T04:00:00.000Z");
  });

  it("round trips storage columns and handles empty columns", () => {
    for (const schedule of [
      daily,
      { kind: "interval" as const, minutes: 15 },
    ]) {
      expect(scheduleFromColumns(scheduleToColumns(schedule))).toEqual(
        schedule,
      );
    }
    expect(
      scheduleFromColumns({
        cron: null,
        intervalMinutes: null,
        timezone: "UTC",
      }),
    ).toBeNull();
    expect(
      scheduleFromColumns({ cron: null, intervalMinutes: 0, timezone: "UTC" }),
    ).toBeNull();
  });

  it("expands UTC date and time for multiple filename occurrences", () => {
    expect(
      expandExportFilename(
        "result-{date}-{time}-{date}.txt",
        new Date("2026-07-11T03:07:00Z"),
      ),
    ).toBe("result-2026-07-11-0307-2026-07-11.txt");
    expect(
      expandExportFilename(
        "result-{date}-{time}.txt",
        new Date("2026-07-12T19:42:00Z"),
      ),
    ).toBe("result-2026-07-12-1942.txt");
  });
});
