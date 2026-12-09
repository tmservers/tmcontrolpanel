import { z } from "zod";
import type { PlayerActivity } from "./power-schedule";

// Match events: a machine is created before the start and deleted after the end.
// Shared by the planner form, the scheduler and the tests, so no server-only imports.

export const MATCH_EVENT_STATUSES = [
  "scheduled",
  "creating",
  "configuring",
  "ready",
  "deleting",
  "done",
  "failed",
  "cancelled",
] as const;
export type MatchEventStatus = (typeof MATCH_EVENT_STATUSES)[number];

// Statuses that hold a login and may hold a machine
export const ACTIVE_MATCH_EVENT_STATUSES = [
  "scheduled",
  "creating",
  "configuring",
  "ready",
  "deleting",
] as const satisfies readonly MatchEventStatus[];

export const isActiveMatchEvent = (status: string): boolean =>
  (ACTIVE_MATCH_EVENT_STATUSES as readonly string[]).includes(status);

export const MAX_EVENT_HOURS = 7 * 24;
export const MAX_CREATE_ATTEMPTS = 3;
export const MAX_CONFIGURE_ATTEMPTS = 3;
// A machine that can't be reached this long after its creation is handed over as it is
export const CONFIGURE_TIMEOUT_MINUTES = 40;
// Time to delete a machine before its login is used again
const LOGIN_BUFFER_MINUTES = 15;

const MINUTE = 60_000;

const resourceId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const isoDate = z.string().datetime({ offset: true });

export const matchLoginSchema = z
  .object({
    login: z
      .string()
      .trim()
      .min(1, "Login is required")
      .max(100)
      .regex(/^\S+$/, "Logins have no spaces"),
    password: z
      .string()
      .trim()
      .min(1, "Password is required")
      .max(200)
      .regex(/^\S+$/, "Passwords have no spaces"),
  })
  .strict();
export type MatchLoginInput = z.infer<typeof matchLoginSchema>;

export const matchSetupSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(100),
    serverId: resourceId,
  })
  .strict();
export type MatchSetupInput = z.infer<typeof matchSetupSchema>;

export const matchEventSchema = z
  .object({
    // Also the server's name in the game
    name: z.string().trim().min(1, "Name is required").max(75),
    setupId: resourceId,
    serverType: z.string().min(1, "Plan is required").max(64),
    location: z.string().min(1, "Location is required").max(64),
    groupId: resourceId.optional(),
    joinPassword: z
      .string()
      .trim()
      .max(100)
      .regex(/^\S*$/, "Passwords have no spaces")
      .optional(),
    includePlugins: z.boolean(),
    startsAt: isoDate,
    endsAt: isoDate,
    leadMinutes: z.number().int().min(10).max(120),
    idleMinutes: z.number().int().min(5).max(120),
    maxOvertimeMinutes: z.number().int().min(0).max(720),
  })
  .strict()
  .superRefine((event, ctx) => {
    const length = Date.parse(event.endsAt) - Date.parse(event.startsAt);
    if (length <= 0)
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "The end must be after the start",
      });
    else if (length > MAX_EVENT_HOURS * 60 * MINUTE)
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "An event lasts at most 7 days",
      });
  });
export type MatchEventInput = z.infer<typeof matchEventSchema>;

export interface EventTimes {
  startsAt: Date;
  endsAt: Date;
  leadMinutes: number;
  idleMinutes: number;
  maxOvertimeMinutes: number;
}

// When the machine is created, and when it is deleted at the latest
export function machineWindow(event: EventTimes): { from: Date; to: Date } {
  return {
    from: new Date(event.startsAt.getTime() - event.leadMinutes * MINUTE),
    to: new Date(event.endsAt.getTime() + event.maxOvertimeMinutes * MINUTE),
  };
}

// Two dedicated servers can't be online with one login, so overtime and deletion count too
export function loginWindowsOverlap(a: EventTimes, b: EventTimes): boolean {
  const first = machineWindow(a);
  const second = machineWindow(b);
  const buffer = LOGIN_BUFFER_MINUTES * MINUTE;
  return (
    first.from.getTime() < second.to.getTime() + buffer &&
    second.from.getTime() < first.to.getTime() + buffer
  );
}

export interface MatchEventState extends EventTimes {
  status: string;
  endRequested: boolean;
  readyAt: Date | null;
  lastActiveAt: Date | null;
  // Only read while the server is ready
  activity: PlayerActivity;
  now: Date;
}

export interface MatchEventDecision {
  action: "create" | "configure" | "delete" | "expire" | null;
  lastActiveAt: Date | null;
}

// What the scheduler does with an event now. An unknown player count is treated as busy, but the
// overtime limit always wins, so no machine keeps running on the bill.
export function decideMatchEvent(event: MatchEventState): MatchEventDecision {
  const now = event.now.getTime();
  const ended = now >= event.endsAt.getTime();
  const { from, to } = machineWindow(event);
  const keep = event.lastActiveAt;

  switch (event.status) {
    case "scheduled":
      if (ended) return { action: "expire", lastActiveAt: keep };
      return {
        action: now >= from.getTime() ? "create" : null,
        lastActiveAt: keep,
      };
    case "creating":
      return {
        action: ended || event.endRequested ? "delete" : "create",
        lastActiveAt: keep,
      };
    case "configuring":
      return {
        action: ended || event.endRequested ? "delete" : "configure",
        lastActiveAt: keep,
      };
    case "deleting":
      return { action: "delete", lastActiveAt: keep };
    case "ready": {
      const lastActiveAt = event.activity === "idle" ? keep : event.now;
      if (event.endRequested || now >= to.getTime())
        return { action: "delete", lastActiveAt };
      if (!ended || event.activity !== "idle")
        return { action: null, lastActiveAt };
      const idleSince = lastActiveAt ?? event.readyAt;
      const idleFor = idleSince ? now - idleSince.getTime() : Infinity;
      return {
        action: idleFor >= event.idleMinutes * MINUTE ? "delete" : null,
        lastActiveAt,
      };
    }
    default:
      return { action: null, lastActiveAt: keep };
  }
}

// Lowercase letters, digits and dashes: valid as a machine name at every provider
export function matchMachineName(eventName: string, suffix: string): string {
  const slug = eventName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 24)
    .replace(/^-+|-+$/g, "");
  return ["match", slug, suffix.toLowerCase()].filter(Boolean).join("-");
}
