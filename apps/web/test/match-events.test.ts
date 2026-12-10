import { hetznerServerNameSchema } from "@/forms/admin/hetzner/server/add-hetzner-server-schema";
import {
  decideMatchEvent,
  loginWindowsOverlap,
  machineChoices,
  matchEventSchema,
  matchLoginSchema,
  matchMachineName,
  type EventTimes,
  type MatchEventState,
} from "@/lib/cloud/match-events";
import type { CloudServerType } from "@/lib/cloud/types";
import { describe, expect, it } from "vitest";

const at = (hhmm: string, day = "2026-01-10") => new Date(`${day}T${hhmm}:00Z`);

// Event 20:00-22:00, 30 min lead, 15 min idle, 60 min overtime
const base: MatchEventState = {
  startsAt: at("20:00"),
  endsAt: at("22:00"),
  leadMinutes: 30,
  idleMinutes: 15,
  maxOvertimeMinutes: 60,
  status: "scheduled",
  endRequested: false,
  checkedAt: null,
  readyAt: at("19:40"),
  lastActiveAt: null,
  activity: "idle",
  now: at("12:00"),
};
const decide = (o: Partial<MatchEventState>) =>
  decideMatchEvent({ ...base, ...o });

describe("decideMatchEvent", () => {
  it("scheduled: waits, creates from the lead minute, expires at the end", () => {
    const checkedAt = at("17:00");
    expect(decide({ now: at("16:29") }).action).toBeNull();
    expect(decide({ now: at("16:30") }).action).toBe("check");
    expect(decide({ now: at("19:29"), checkedAt }).action).toBeNull();
    expect(decide({ now: at("19:30") }).action).toBe("create");
    expect(decide({ now: at("21:59") }).action).toBe("create");
    expect(decide({ now: at("22:00") }).action).toBe("expire");
    expect(decide({ now: at("23:00") }).action).toBe("expire");
  });

  it("creating: retries, deletes once ended or end requested", () => {
    expect(decide({ status: "creating", now: at("20:00") }).action).toBe(
      "create",
    );
    expect(decide({ status: "creating", now: at("22:00") }).action).toBe(
      "delete",
    );
    expect(
      decide({ status: "creating", now: at("20:00"), endRequested: true })
        .action,
    ).toBe("delete");
  });

  it("configuring again keeps the overtime of a server that was ready", () => {
    const again = { status: "configuring", now: at("22:30") };
    expect(decide(again).action).toBe("configure");
    expect(decide({ ...again, now: at("23:00") }).action).toBe("delete");
  });

  it("configuring: configures, deletes once ended or end requested", () => {
    expect(decide({ status: "configuring", now: at("20:00") }).action).toBe(
      "configure",
    );
    expect(
      decide({ status: "configuring", now: at("22:30"), readyAt: null }).action,
    ).toBe("delete");
    expect(
      decide({ status: "configuring", now: at("20:00"), endRequested: true })
        .action,
    ).toBe("delete");
  });

  it("deleting always deletes", () => {
    expect(decide({ status: "deleting", now: at("10:00") }).action).toBe(
      "delete",
    );
    expect(decide({ status: "deleting", now: at("23:59") }).action).toBe(
      "delete",
    );
  });

  it("ready: keeps an idle server before the end", () => {
    expect(
      decide({ status: "ready", now: at("21:00"), activity: "idle" }).action,
    ).toBeNull();
  });

  it("ready: deletes after the end only once idle long enough, from readyAt", () => {
    const ready = {
      status: "ready",
      activity: "idle" as const,
      readyAt: at("21:55"),
    };
    expect(decide({ ...ready, now: at("22:09") }).action).toBeNull();
    expect(decide({ ...ready, now: at("22:10") }).action).toBe("delete");
  });

  it("ready: uses lastActiveAt over readyAt", () => {
    const o = {
      status: "ready",
      activity: "idle" as const,
      lastActiveAt: at("22:05"),
    };
    expect(decide({ ...o, now: at("22:19") }).action).toBeNull();
    expect(decide({ ...o, now: at("22:20") }).action).toBe("delete");
  });

  it("ready: busy or unknown keeps the server and records activity", () => {
    for (const activity of ["busy", "unknown"] as const) {
      const d = decide({ status: "ready", activity, now: at("22:30") });
      expect(d.action).toBeNull();
      expect(d.lastActiveAt).toEqual(at("22:30"));
    }
  });

  it("ready: overtime limit deletes even when busy or unknown", () => {
    for (const activity of ["busy", "unknown"] as const) {
      expect(
        decide({ status: "ready", activity, now: at("23:00") }).action,
      ).toBe("delete");
    }
  });

  it("ready: endRequested deletes at once", () => {
    expect(
      decide({
        status: "ready",
        endRequested: true,
        activity: "busy",
        now: at("20:30"),
      }).action,
    ).toBe("delete");
  });

  it("finished statuses do nothing", () => {
    for (const status of ["done", "failed", "cancelled"]) {
      expect(decide({ status, now: at("22:30") }).action).toBeNull();
    }
  });
});

describe("loginWindowsOverlap", () => {
  const ev = (start: string, end: string, day = "2026-01-10"): EventTimes => ({
    startsAt: at(start, day),
    endsAt: at(end, day),
    leadMinutes: 30,
    idleMinutes: 15,
    maxOvertimeMinutes: 60,
  });

  it("is symmetric and counts lead time and overtime", () => {
    const a = ev("20:00", "22:00"); // window 19:30-23:00
    const b = ev("23:30", "23:50"); // window 23:00-00:50
    expect(loginWindowsOverlap(a, b)).toBe(true); // buffer
    expect(loginWindowsOverlap(b, a)).toBe(true);
    const c = ev("22:30", "23:00"); // from 22:00 overlaps a's overtime
    expect(loginWindowsOverlap(a, c)).toBe(true);
    expect(loginWindowsOverlap(c, a)).toBe(true);
  });

  it("allows back-to-back events beyond the 15 minute buffer", () => {
    const a = ev("20:00", "22:00"); // ends 23:00 (+15 = 23:15)
    const b = ev("23:50", "23:55"); // from 23:20
    expect(loginWindowsOverlap(a, b)).toBe(false);
    expect(loginWindowsOverlap(b, a)).toBe(false);
  });

  it("does not overlap on different days", () => {
    expect(
      loginWindowsOverlap(
        ev("20:00", "22:00"),
        ev("20:00", "22:00", "2026-01-12"),
      ),
    ).toBe(false);
  });
});

describe("matchEventSchema", () => {
  const valid = {
    name: "Cup",
    setupId: "setup_1",
    serverType: "cx22",
    location: "fsn1",
    includePlugins: true,
    allowFallback: true,
    startsAt: "2026-01-10T20:00:00Z",
    endsAt: "2026-01-10T22:00:00Z",
    leadMinutes: 30,
    idleMinutes: 15,
    maxOvertimeMinutes: 60,
  };

  it("accepts a valid event", () => {
    expect(matchEventSchema.safeParse(valid).success).toBe(true);
    expect(
      matchEventSchema.safeParse({ ...valid, joinPassword: "abc123" }).success,
    ).toBe(true);
  });

  it("rejects end before or equal to start", () => {
    expect(
      matchEventSchema.safeParse({ ...valid, endsAt: valid.startsAt }).success,
    ).toBe(false);
    expect(
      matchEventSchema.safeParse({ ...valid, endsAt: "2026-01-10T19:00:00Z" })
        .success,
    ).toBe(false);
  });

  it("rejects events longer than 7 days", () => {
    expect(
      matchEventSchema.safeParse({ ...valid, endsAt: "2026-01-17T20:00:00Z" })
        .success,
    ).toBe(true);
    expect(
      matchEventSchema.safeParse({ ...valid, endsAt: "2026-01-17T20:01:00Z" })
        .success,
    ).toBe(false);
  });

  it("rejects unknown keys and spaces in the join password", () => {
    expect(matchEventSchema.safeParse({ ...valid, extra: 1 }).success).toBe(
      false,
    );
    expect(
      matchEventSchema.safeParse({ ...valid, joinPassword: "a b" }).success,
    ).toBe(false);
  });
});

describe("matchLoginSchema", () => {
  it("trims and accepts symbols and backslashes", () => {
    const r = matchLoginSchema.parse({
      login: "  my_login ",
      password: " p@ss\\w0rd!#$ ",
    });
    expect(r).toEqual({ login: "my_login", password: "p@ss\\w0rd!#$" });
  });

  it("rejects inner spaces", () => {
    expect(
      matchLoginSchema.safeParse({ login: "a b", password: "x" }).success,
    ).toBe(false);
    expect(
      matchLoginSchema.safeParse({ login: "a", password: "x y" }).success,
    ).toBe(false);
  });
});

describe("matchMachineName", () => {
  const names = [
    "BNL Cup #4 — Finals!",
    "$f00Cup",
    "日本",
    "x".repeat(75),
    "A-".repeat(37) + "B",
  ];

  it.each(names)("is a valid Hetzner name for %s", (name) => {
    for (const suffix of ["", "ab12cd"]) {
      const out = matchMachineName(name, suffix);
      expect(out.length).toBeLessThanOrEqual(64);
      expect(hetznerServerNameSchema.safeParse(out).success).toBe(true);
    }
  });
});

describe("machineChoices", () => {
  const type = (
    id: string,
    cores: number,
    prices: Record<string, number>,
    architecture: "x86" | "arm" = "x86",
  ): CloudServerType => ({
    id,
    name: id,
    description: id,
    cores,
    memoryGb: cores * 2,
    diskGb: 40,
    architecture,
    includedTrafficGb: null,
    prices: Object.entries(prices).map(([location, hourly]) => ({
      location,
      hourly,
      monthly: 0,
      currency: "EUR",
    })),
  });
  const locations = [
    ["fsn1", "DE"],
    ["hel1", "FI"],
    ["ash", "US"],
  ].map(([id, country]) => ({
    id,
    name: id,
    description: id,
    country,
    city: null,
  }));
  const wanted = { serverType: "small", location: "fsn1" };

  it("offers strong enough, affordable, nearby x86 machines after the planned one", () => {
    const choices = machineChoices(
      wanted,
      [
        type("tiny", 1, { fsn1: 0.5 }),
        type("small", 2, { fsn1: 1, hel1: 1.1, ash: 1 }),
        type("medium", 4, { fsn1: 1.8, hel1: 2 }),
        type("huge", 16, { fsn1: 9 }),
        type("arm", 2, { fsn1: 1 }, "arm"),
      ],
      locations,
    );
    expect(choices.map((c) => `${c.serverType}@${c.location}`)).toEqual([
      "small@fsn1",
      "medium@fsn1",
      "small@hel1",
      "medium@hel1",
    ]);
  });

  it("keeps the planned machine when its price is unknown", () => {
    expect(machineChoices(wanted, [], locations)).toEqual([wanted]);
  });
});
