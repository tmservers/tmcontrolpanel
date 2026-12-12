import {
  WATCHDOG_ACTION_LABELS,
  WATCHDOG_REASON_LABELS,
  WEBHOOK_TEST_EVENT,
  type WatchdogAction,
  type WatchdogReason,
  type WebhookPayload,
} from "@tmcontrolpanel/shared";

export interface DiscordEmbed {
  title: string;
  description?: string;
  color: number;
  fields?: { name: string; value: string; inline?: boolean }[];
  timestamp: string;
  footer: { text: string };
}

export interface DiscordMessage {
  username: string;
  allowed_mentions: { parse: [] };
  embeds: DiscordEmbed[];
}

export function stripTmFormatting(text: string): string {
  return text
    .replace(/\$\$/g, "\u0000")
    .replace(/\$[0-9a-fA-F]{3}/g, "")
    .replace(/\$[lh]\[[^\]]*\]/gi, "")
    .replace(/\$(?:[oiwntsgzmlh<>])/gi, "")
    .replace(/\u0000/g, "$");
}

export function escapeMarkdown(text: string): string {
  return text.replace(/[\\*_~`|>]/g, "\\$&");
}

export function formatRaceTime(ms: number): string {
  if (ms <= 0) return "-";
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  const millis = Math.floor(ms % 1000);
  return `${minutes}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
}

const limit = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;
const safe = (value: string) => escapeMarkdown(stripTmFormatting(value));
const field = (name: string, value: string, inline?: boolean) => ({
  name: limit(name, 256),
  value: limit(value || "-", 1024),
  ...(inline === undefined ? {} : { inline }),
});

const reasonLabel = (reason: unknown) =>
  WATCHDOG_REASON_LABELS[reason as WatchdogReason] ?? safe(String(reason));
const actionLabel = (action: unknown) =>
  WATCHDOG_ACTION_LABELS[action as WatchdogAction] ?? safe(String(action));

// "1h 4m", "4m 12s" or "12s"
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${sec}s`;
  return `${sec}s`;
}

export function toDiscordMessage(payload: WebhookPayload): DiscordMessage {
  const d = payload.data as Record<string, any>;
  let title = payload.type;
  let description: string | undefined;
  let color = 0x95a5a6;
  let fields: DiscordEmbed["fields"] = [];
  switch (payload.type) {
    case "server.connected":
      title = "Server connected";
      color = 0x2ecc71;
      break;
    case "server.disconnected":
      title = "Server disconnected";
      color = 0xe74c3c;
      description = d.reason ? safe(d.reason) : undefined;
      break;
    case "match.started":
      title = "Match started";
      color = 0x3498db;
      fields = [
        field("Mode", safe(d.mode)),
        field("Map", safe(d.mapName ?? d.mapUid ?? "-")),
      ];
      break;
    case "match.finished": {
      title = "Match finished";
      color = 0xf1c40f;
      description = (d.standings ?? [])
        .slice(0, 10)
        .map(
          (s: any) =>
            `**${s.rank}.** ${safe(s.name)} — ${s.points} pts${s.bestTime > 0 ? ` (${formatRaceTime(s.bestTime)})` : ""}`,
        )
        .join("\n");
      const team = (d.teams ?? []).find((t: any) => t.id === d.winnerTeam);
      const winner =
        d.useTeams && team
          ? safe(team.name)
          : (d.standings ?? []).find((s: any) => s.login === d.winnerPlayer)
              ?.name;
      if (winner) fields.push(field("Winner", safe(winner)));
      if (d.useTeams)
        fields.push(
          field(
            "Teams",
            (d.teams ?? [])
              .map((t: any) => `${safe(t.name)} — ${t.points} pts`)
              .join("\n") || "-",
          ),
        );
      break;
    }
    case "map.changed":
      title = "Map changed";
      color = 0x9b59b6;
      description = safe(d.mapName ?? d.mapUid);
      if (d.previousMapUid)
        fields = [
          field("Previous map", safe(d.previousMapName ?? d.previousMapUid)),
        ];
      break;
    case "record.new":
      title = "New server record";
      color = 0xf1c40f;
      description = `${safe(d.name)} drove **${formatRaceTime(d.time)}** on ${safe(d.mapName ?? d.mapUid)}`;
      fields = [
        field(
          "Improvement",
          d.previousTime != null
            ? `-${((d.previousTime - d.time) / 1000).toFixed(3)}`
            : "First time on this map",
        ),
      ];
      break;
    case "player.kicked":
    case "player.banned":
      title =
        payload.type === "player.kicked"
          ? "Player kicked"
          : d.blacklisted
            ? "Player blacklisted"
            : "Player banned";
      color = payload.type === "player.kicked" ? 0xe67e22 : 0xe74c3c;
      fields = [field("Login", safe(d.login))];
      if (d.reason) fields.push(field("Reason", safe(d.reason)));
      break;
    case "plugin.crashed":
      title = "Plugin crashed";
      color = 0xe74c3c;
      fields = [field("Plugin", safe(d.plugin))];
      description = safe(d.error);
      break;
    case "plugin.disabled":
      title = "Plugin disabled";
      color = 0xe67e22;
      fields = [field("Plugin", safe(d.plugin))];
      description = safe(d.reason);
      break;
    case "watchdog.unhealthy":
      title = "Server unhealthy";
      color = 0xe67e22;
      description = reasonLabel(d.reason);
      fields = [field("Details", safe(String(d.detail ?? "")))];
      break;
    case "watchdog.recovering":
      title = "Recovery attempt";
      color = d.ok ? 0xe67e22 : 0xe74c3c;
      fields = [
        field("Action", actionLabel(d.action), true),
        field("Attempt", `${d.attempt} / ${d.maxAttempts}`, true),
        field("Reason", reasonLabel(d.reason)),
      ];
      if (d.error) fields.push(field("Error", safe(String(d.error))));
      break;
    case "watchdog.recovered":
      title = "Server recovered";
      color = 0x2ecc71;
      fields = [
        field("Attempts", String(d.attempts), true),
        field("Downtime", formatDuration(d.downtimeMs), true),
      ];
      break;
    case "watchdog.gave_up":
      title = "Watchdog gave up";
      color = 0xe74c3c;
      description = `Stopped after ${d.attempts} attempts; the server needs attention.`;
      fields = [field("Reason", reasonLabel(d.reason))];
      break;
    case "watchdog.acknowledged":
      title = "Incident acknowledged";
      color = 0x3498db;
      description =
        "The watchdog stops alerting and recovering until the server is healthy again.";
      fields = [field("Reason", reasonLabel(d.reason))];
      break;
    case "scheduled_task.failed":
      title = "Scheduled task failed";
      color = 0xe67e22;
      fields = [
        field("Task", safe(String(d.name))),
        field("Type", safe(String(d.type)), true),
      ];
      if (d.error) description = safe(String(d.error));
      break;
    case "cloud.machine.state_changed":
      title = "Cloud machine power change";
      color = 0x3498db;
      fields = [
        field("Machine", safe(String(d.machineName))),
        field("Action", safe(String(d.action)), true),
        field("Now", safe(String(d.status)), true),
        field("Source", safe(String(d.source)), true),
      ];
      break;
    case WEBHOOK_TEST_EVENT:
      title = "Test notification";
      description = "This webhook is set up correctly.";
      break;
    default:
      description = JSON.stringify(payload.data) ?? "null";
  }
  const embed: DiscordEmbed = {
    title: limit(title, 256),
    color,
    timestamp: payload.occurredAt,
    footer: {
      text: limit(safe(payload.server.name ?? payload.server.id), 2048),
    },
  };
  if (description !== undefined) embed.description = limit(description, 4096);
  const bounded = (fields ?? [])
    .slice(0, 25)
    .map((f) => field(f.name, f.value, f.inline));
  if (bounded.length) embed.fields = bounded;
  return {
    username: "TMControlPanel",
    allowed_mentions: { parse: [] },
    embeds: [embed],
  };
}
