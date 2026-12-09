import type { MatchEventStatus } from "@/lib/cloud/match-events";
import type { CloudPrice } from "@/lib/cloud/types";
import type { MatchEventRow } from "@/services/cloud/match-events";

export const STATUS_LABELS: Record<MatchEventStatus, string> = {
  scheduled: "Planned",
  creating: "Creating",
  configuring: "Setting up",
  ready: "Ready",
  deleting: "Deleting",
  done: "Finished",
  failed: "Failed",
  cancelled: "Cancelled",
};

const WORKING = "bg-amber-500/15 text-amber-700 dark:text-amber-400";

export const STATUS_CLASSES: Record<MatchEventStatus, string> = {
  scheduled: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  creating: WORKING,
  configuring: WORKING,
  ready: "bg-green-500/15 text-green-700 dark:text-green-400",
  deleting: WORKING,
  done: "bg-muted text-muted-foreground",
  failed: "bg-destructive/10 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
};

// Statuses with a machine that is not being deleted yet
export const RUNNING_STATUSES: MatchEventStatus[] = [
  "creating",
  "configuring",
  "ready",
];
export const CHANGEABLE_STATUSES: MatchEventStatus[] = [
  "scheduled",
  ...RUNNING_STATUSES,
];

export function statusLabel(event: MatchEventRow): string {
  return event.endRequested && RUNNING_STATUSES.includes(event.status)
    ? "Ending"
    : STATUS_LABELS[event.status];
}

const pad = (value: number) => String(value).padStart(2, "0");

// Value for a datetime-local input, in the browser's time zone
export function toLocalInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromLocalInput(value: string): Date {
  return new Date(value);
}

const WHEN_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
};

export const formatWhen = (date: Date) =>
  date.toLocaleString(undefined, WHEN_FORMAT);

// Moves by whole weeks, so the weekday and local time stay the same
export function addWeeks(date: Date, weeks: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + weeks * 7);
  return next;
}

// Start and end of a duplicate: the same times in the first week that is still ahead
export function nextWeekSlot(startsAt: Date, endsAt: Date, now = new Date()) {
  let weeks = 0;
  while (addWeeks(startsAt, weeks).getTime() <= now.getTime()) weeks++;
  return {
    startsAt: addWeeks(startsAt, weeks),
    endsAt: addWeeks(endsAt, weeks),
  };
}

export function formatHourly(price: CloudPrice): string {
  return `${new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: price.currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(price.hourly)}/h`;
}
