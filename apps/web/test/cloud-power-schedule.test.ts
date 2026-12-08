import {
  cloudPowerScheduleSchema,
  decidePower,
  inPowerWindow,
  localTime,
  type PowerDecisionInput,
} from "@/lib/cloud/power-schedule";
import { describe, expect, it } from "vitest";

const friday = { day: 5, start: "22:00", stop: "02:00" };
const base: PowerDecisionInput = {
  enabled: true,
  timezone: "UTC",
  windows: [],
  idleStopMinutes: 0,
  scheduleState: null,
  lastActiveAt: null,
  status: "off",
  activity: "unknown",
  now: new Date("2026-01-02T23:00:00Z"),
};

describe("cloud power schedule", () => {
  it("validates idle limits, differing endpoints, and time zones", () => {
    const valid = {
      enabled: true,
      timezone: "UTC",
      windows: [],
      idleStopMinutes: 0,
    };
    expect(cloudPowerScheduleSchema.safeParse(valid).success).toBe(true);
    for (const idleStopMinutes of [15, 1440])
      expect(
        cloudPowerScheduleSchema.safeParse({ ...valid, idleStopMinutes })
          .success,
      ).toBe(true);
    for (const idleStopMinutes of [1, 14, 1441])
      expect(
        cloudPowerScheduleSchema.safeParse({ ...valid, idleStopMinutes })
          .success,
      ).toBe(false);
    expect(
      cloudPowerScheduleSchema.safeParse({ ...valid, timezone: "Mars/Olympus" })
        .success,
    ).toBe(false);
    expect(
      cloudPowerScheduleSchema.safeParse({
        ...valid,
        windows: [{ ...friday, stop: "22:00" }],
      }).success,
    ).toBe(false);
  });

  it("converts local time and evaluates same-day and overnight windows across week wrap", () => {
    expect(
      localTime(new Date("2026-01-02T23:30:00Z"), "Europe/Amsterdam"),
    ).toEqual({ day: 6, minute: 30 });
    expect(
      inPowerWindow([friday], "UTC", new Date("2026-01-02T23:00:00Z")),
    ).toBe(true);
    expect(
      inPowerWindow([friday], "UTC", new Date("2026-01-03T01:00:00Z")),
    ).toBe(true);
    expect(
      inPowerWindow([friday], "UTC", new Date("2026-01-03T03:00:00Z")),
    ).toBe(false);
    expect(
      inPowerWindow(
        [{ day: 6, start: "22:00", stop: "02:00" }],
        "UTC",
        new Date("2026-01-04T01:00:00Z"),
      ),
    ).toBe(true);
    expect(
      inPowerWindow(
        [{ day: 5, start: "23:00", stop: "23:59" }],
        "Europe/Amsterdam",
        new Date("2026-01-02T22:30:00Z"),
      ),
    ).toBe(true);
    expect(
      inPowerWindow(
        [{ day: 5, start: "23:00", stop: "23:59" }],
        "UTC",
        new Date("2026-01-02T22:30:00Z"),
      ),
    ).toBe(false);
  });

  it("records the initial window state and acts only at later transitions", () => {
    const window = [{ day: 5, start: "22:00", stop: "23:59" }];
    expect(decidePower({ ...base, windows: window })).toMatchObject({
      action: null,
      scheduleState: "on",
    });
    expect(
      decidePower({ ...base, windows: window, scheduleState: "off" }),
    ).toMatchObject({
      action: "start",
      reason: "schedule",
      scheduleState: "on",
    });
    expect(
      decidePower({
        ...base,
        windows: window,
        scheduleState: "off",
        status: "running",
      }),
    ).toMatchObject({ action: null, scheduleState: "on" });
    expect(
      decidePower({
        ...base,
        windows: window,
        scheduleState: "on",
        status: "running",
        now: new Date("2026-01-03T01:00:00Z"),
      }),
    ).toMatchObject({
      action: "stop",
      reason: "schedule",
      scheduleState: "off",
    });
  });

  it("clears disabled state and applies idle grace and reset rules", () => {
    expect(
      decidePower({
        ...base,
        enabled: false,
        scheduleState: "on",
        lastActiveAt: base.now,
      }),
    ).toMatchObject({
      action: null,
      reason: null,
      scheduleState: null,
      lastActiveAt: null,
    });
    const running = {
      ...base,
      status: "running" as const,
      idleStopMinutes: 15,
    };
    expect(decidePower(running)).toMatchObject({
      action: null,
      lastActiveAt: base.now,
    });
    expect(
      decidePower({
        ...running,
        lastActiveAt: new Date(base.now.getTime() - 15 * 60_000),
        activity: "idle",
      }),
    ).toMatchObject({ action: "stop", reason: "idle", lastActiveAt: null });
    for (const activity of ["busy", "unknown"] as const)
      expect(
        decidePower({ ...running, lastActiveAt: new Date(0), activity }),
      ).toMatchObject({ action: null, lastActiveAt: base.now });
    expect(
      decidePower({ ...running, status: "off", lastActiveAt: base.now }),
    ).toMatchObject({ action: null, lastActiveAt: null });
    expect(
      decidePower({ ...running, idleStopMinutes: 0, lastActiveAt: base.now }),
    ).toMatchObject({ action: null, lastActiveAt: null });
  });
});
