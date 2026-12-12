import { z } from "zod";
import type { WatchdogAction, WatchdogReason } from "./watchdog";

// Events a webhook can subscribe to. New features (e.g. scheduled tasks) add their types here.
export const WEBHOOK_EVENTS = [
  "server.connected",
  "server.disconnected",
  "match.started",
  "match.finished",
  "map.changed",
  "record.new",
  "player.kicked",
  "player.banned",
  "plugin.crashed",
  "plugin.disabled",
  "watchdog.unhealthy",
  "watchdog.recovering",
  "watchdog.recovered",
  "watchdog.gave_up",
  "watchdog.acknowledged",
  "scheduled_task.failed",
  "cloud.machine.state_changed",
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number];

// Sent by "Send test"; not subscribable
export const WEBHOOK_TEST_EVENT = "webhook.test";

export const WEBHOOK_EVENT_DESCRIPTIONS: Record<WebhookEventType, string> = {
  "server.connected": "The panel connected to the dedicated server",
  "server.disconnected": "The connection to the dedicated server was lost",
  "match.started": "A match started",
  "match.finished": "A match finished, with the final standings",
  "map.changed": "A different map was loaded",
  "record.new": "A new best time on this server",
  "player.kicked": "A player was kicked",
  "player.banned": "A player was banned or blacklisted",
  "plugin.crashed": "A plugin failed to load",
  "plugin.disabled": "A plugin was turned off after errors",
  "watchdog.unhealthy": "The health watchdog found the server unhealthy",
  "watchdog.recovering": "The watchdog ran a recovery action",
  "watchdog.recovered": "The server is healthy again after an incident",
  "watchdog.gave_up": "The watchdog stopped after its maximum attempts",
  "watchdog.acknowledged":
    "An incident was acknowledged, so the watchdog stops alerting and recovering",
  "scheduled_task.failed": "A scheduled task failed",
  "cloud.machine.state_changed":
    "A power action changed a cloud machine this server runs on",
};

export const WEBHOOK_TYPES = ["discord", "generic"] as const;
export type WebhookType = (typeof WEBHOOK_TYPES)[number];

export interface WebhookStanding {
  rank: number;
  login: string;
  name: string;
  points: number;
  // Best race time in ms, -1 when none
  bestTime: number;
}

// Data per event type; the payload envelope carries the server and timestamp
export interface WebhookEventData {
  "server.connected": Record<string, never>;
  "server.disconnected": { reason?: string };
  "match.started": {
    mode: string;
    mapUid: string | null;
    mapName: string | null;
  };
  "match.finished": {
    mode: string;
    mapUid: string | null;
    mapName: string | null;
    useTeams: boolean;
    winnerTeam: number;
    winnerPlayer: string;
    standings: WebhookStanding[];
    teams: { id: number; name: string; points: number }[];
  };
  "map.changed": {
    mapUid: string;
    mapName: string | null;
    // The map loaded before it, null when this worker has not seen one since it took the server
    previousMapUid: string | null;
    previousMapName: string | null;
  };
  "record.new": {
    mapUid: string;
    mapName: string | null;
    login: string;
    name: string;
    time: number;
    // Previous best in ms, null when the map had no time yet
    previousTime: number | null;
    previousLogin: string | null;
  };
  "player.kicked": { login: string; reason?: string };
  "player.banned": { login: string; reason?: string; blacklisted: boolean };
  "plugin.crashed": { plugin: string; error: string };
  "plugin.disabled": { plugin: string; reason: string };
  "watchdog.unhealthy": { reason: WatchdogReason; detail: string };
  "watchdog.recovering": {
    action: WatchdogAction;
    reason: WatchdogReason;
    attempt: number;
    maxAttempts: number;
    ok: boolean;
    error?: string;
  };
  "watchdog.recovered": { attempts: number; downtimeMs: number };
  "watchdog.gave_up": { reason: WatchdogReason; attempts: number };
  "watchdog.acknowledged": { reason: WatchdogReason; attempts: number };
  "scheduled_task.failed": {
    taskId: string;
    name: string;
    type: string;
    error: string | null;
    scheduledFor: string;
    durationMs: number;
  };
  // Sent once per panel server linked to the machine by its public IP
  "cloud.machine.state_changed": {
    machineId: string;
    machineName: string;
    action: "on" | "off" | "reboot";
    previousStatus: string;
    // The state the machine is moving to; the provider confirms it later
    status: "starting" | "stopping";
    source: "panel" | "schedule";
  };
}

// The JSON body of a generic webhook; Discord gets an embed built from it
export interface WebhookPayload<T extends string = string> {
  id: string;
  type: T;
  occurredAt: string;
  server: { id: string; name: string | null };
  data: T extends WebhookEventType ? WebhookEventData[T] : unknown;
}

export const webhookEventsSchema = z
  .array(z.enum(WEBHOOK_EVENTS))
  .min(1, "Select at least one event")
  .max(WEBHOOK_EVENTS.length)
  .transform((events) => [...new Set(events)]);

// Stored event list (JSON) to known event types; unknown entries are dropped
export function parseWebhookEvents(value: unknown): WebhookEventType[] {
  if (!Array.isArray(value)) return [];
  const known = new Set<string>(WEBHOOK_EVENTS);
  return value.filter((e): e is WebhookEventType => known.has(e));
}

const DISCORD_HOSTS = new Set([
  "discord.com",
  "discordapp.com",
  "canary.discord.com",
  "ptb.discord.com",
]);

export function isDiscordWebhookUrl(url: URL): boolean {
  return (
    url.protocol === "https:" &&
    DISCORD_HOSTS.has(url.hostname) &&
    url.pathname.startsWith("/api/webhooks/")
  );
}

// Syntax check shared by the form and the Server Action; private targets are refused at delivery
export function webhookUrlProblem(
  input: string,
  type: WebhookType,
): string | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return "Enter a valid URL";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:")
    return "Only http:// and https:// URLs are allowed";
  if (url.username || url.password)
    return "URLs with a user name or password are not allowed";
  if (type === "discord" && !isDiscordWebhookUrl(url))
    return "Use a Discord webhook URL (https://discord.com/api/webhooks/...)";
  return null;
}

// Body of POST /internal/servers/:id/events: publishes an event as if the server raised it
export const panelEventBodySchema = z.object({
  type: z.enum(WEBHOOK_EVENTS),
  data: z.record(z.unknown()).default({}),
});
export type PanelEventBody = z.input<typeof panelEventBodySchema>;

export const webhookTestBodySchema = z.object({
  server: z.object({ id: z.string(), name: z.string().nullable() }).optional(),
});
export type WebhookTestBody = z.input<typeof webhookTestBodySchema>;

export interface WebhookTestResult {
  ok: boolean;
  status: number | null;
  error: string | null;
  durationMs: number;
}
