import { redactSecrets } from "@/lib/audit-redact";
import type { ControllerStatus } from "@/lib/controllers/definitions";
import type {
  AuditEntry,
  ServerAuditLog,
} from "@/services/database/audit-logs";
import type { ChatMessage } from "@/services/database/chat-messages";
import type { getMatchAs, MatchSummary } from "@/services/database/matches";
import type {
  PlayerProfile,
  PlayerSearchResult,
} from "@/services/database/player-profiles";
import type { ScheduledTaskRow } from "@/services/database/scheduled-tasks";
import type { ServerSnapshotSummary } from "@/services/database/snapshots";
import type { ModeScriptInfo } from "@/types/gbx";
import type { ServerPlugin } from "@/types/gbx/server-plugin";
import type { JukeboxMap } from "@/types/map";
import type { InstalledPlugin } from "@/types/plugins/catalog";
import type { Maps } from "@tmcontrolpanel/db";
import type { PlayerInfo, SMapInfo } from "@tmcontrolpanel/shared";
import type {
  ApiAuditLog,
  ApiAuditLogEntry,
  ApiChatLogEntry,
  ApiController,
  ApiInstalledPlugin,
  ApiJukeboxEntry,
  ApiListedPlayer,
  ApiMap,
  ApiMatch,
  ApiMatchDetail,
  ApiPlayer,
  ApiPlayerProfile,
  ApiPlayerSearchResult,
  ApiScheduledTask,
  ApiScriptInfo,
  ApiServerScriptPlugin,
  ApiSnapshotSummary,
} from "@tmcontrolpanel/shared/public-api";
import "server-only";

// Panel and GBX shapes to the public API's DTOs; the route wrapper strips anything extra

export function toApiPlayer(player: PlayerInfo): ApiPlayer {
  return {
    login: player.login,
    nickName: player.nickName,
    playerId: player.playerId,
    teamId: player.teamId,
    spectator: player.spectatorStatus % 10 !== 0,
  };
}

export function toApiListedPlayer(player: PlayerInfo): ApiListedPlayer {
  return { login: player.login, nickName: player.nickName };
}

export function toApiMap(map: Maps): ApiMap {
  return {
    uid: map.uid,
    name: map.name,
    fileName: map.fileName,
    author: map.author,
    authorNickname: map.authorNickname,
    medals: {
      author: map.authorTime,
      gold: map.goldTime,
      silver: map.silverTime,
      bronze: map.bronzeTime,
    },
  };
}

// Map info straight from the dedicated server, for maps the panel may not have stored
export function toApiMapInfo(map: SMapInfo): ApiMap {
  return {
    uid: map.UId,
    name: map.Name,
    fileName: map.FileName,
    author: map.Author,
    authorNickname: map.AuthorNickname,
    medals: {
      author: map.AuthorTime,
      gold: map.GoldTime,
      silver: map.SilverTime,
      bronze: map.BronzeTime,
    },
  };
}

// Jukebox entries come from Redis as JSON, so QueuedAt may already be a string
export function toApiJukeboxEntry(entry: JukeboxMap): ApiJukeboxEntry {
  return {
    map: toApiMap(entry),
    queuedBy: {
      login: entry.QueuedBy,
      displayName: entry.QueuedByDisplayName,
    },
    queuedAt: new Date(entry.QueuedAt).toISOString(),
  };
}

export function toApiMatch(match: MatchSummary): ApiMatch {
  return {
    id: match.id,
    mode: match.mode,
    map: { uid: match.map.uid, name: match.map.name },
    recordCount: match._count.records,
    createdAt: match.createdAt.toISOString(),
  };
}

export function toApiMatchDetail(
  match: NonNullable<Awaited<ReturnType<typeof getMatchAs>>>,
): ApiMatchDetail {
  return {
    ...toApiMatch(match),
    records: match.records.map((record) => ({
      login: record.login,
      nickName: record.user?.nickName ?? null,
      time: record.time,
      round: record.round,
      points: record.points,
    })),
  };
}

export function toApiScriptInfo(info: ModeScriptInfo): ApiScriptInfo {
  const describe = (d: {
    Name: string;
    Desc: string;
    Type: string;
    Default: string;
  }) => ({
    name: d.Name,
    description: d.Desc,
    type: d.Type,
    default: d.Default,
  });
  return {
    name: info.Name,
    description: info.Description,
    version: info.Version,
    compatibleMapTypes: info.CompatibleMapTypes,
    settings: (info.ParamDescs ?? []).map(describe),
    commands: (info.CommandDescs ?? []).map(describe),
  };
}

export function toApiInstalledPlugin(
  plugin: InstalledPlugin,
): ApiInstalledPlugin {
  const version = (v: InstalledPlugin["versions"][number]) => ({
    version: v.version,
    capabilities: v.capabilities,
    yanked: v.yanked,
  });
  return {
    id: plugin.pluginId,
    slug: plugin.slug,
    name: plugin.name,
    description: plugin.description,
    author: plugin.author,
    source: plugin.source,
    version: plugin.version,
    enabled: plugin.enabled,
    yanked: plugin.yanked,
    grantedCapabilities: plugin.grantedCapabilities,
    config: plugin.config,
    setSecrets: plugin.setSecrets,
    update: plugin.update ? version(plugin.update) : null,
    versions: plugin.versions.map(version),
  };
}

export function toApiServerScriptPlugin(
  plugin: ServerPlugin,
): ApiServerScriptPlugin {
  return {
    name: plugin.Name,
    settings: (plugin.SettingsDesc ?? []).map((d) => ({
      name: d.Name,
      description: d.Desc,
      type: d.Type,
      default: String(d.Default),
    })),
    values: plugin.SettingsValues ?? {},
  };
}

// Details go through the same redaction as the panel; nothing else in an entry holds secrets
export function toApiAuditLogEntry(log: AuditEntry): ApiAuditLogEntry {
  return {
    ...toApiAuditLog(log),
    target: { type: log.targetType, id: log.targetId },
  };
}

export function toApiAuditLog(log: ServerAuditLog): ApiAuditLog {
  return {
    id: log.id,
    action: log.action,
    actor: log.user
      ? { login: log.user.login, nickName: log.user.nickName }
      : null,
    via: log.apiKey?.name ?? null,
    details: redactSecrets(log.details ?? null),
    error: log.error,
    createdAt: log.createdAt.toISOString(),
  };
}

export function toApiScheduledTask(task: ScheduledTaskRow): ApiScheduledTask {
  return {
    id: task.id,
    name: task.name,
    action: { type: task.type, params: task.params },
    schedule: task.schedule,
    enabled: task.enabled,
    nextRunAt: task.nextRunAt?.toISOString() ?? null,
    lastRun: task.lastRunAt
      ? {
          at: task.lastRunAt.toISOString(),
          status: task.lastStatus,
          error: task.lastError,
          durationMs: task.lastDurationMs,
        }
      : null,
    createdAt: task.createdAt.toISOString(),
  };
}

export function toApiSnapshotSummary(
  snapshot: ServerSnapshotSummary,
): ApiSnapshotSummary {
  return {
    id: snapshot.id,
    name: snapshot.name,
    trigger: snapshot.trigger,
    reason: snapshot.reason,
    createdAt: snapshot.createdAt.toISOString(),
    createdBy: snapshot.createdBy,
  };
}

// Only what the container reports; the capability flags beyond update are panel internals
export function toApiController(status: ControllerStatus): ApiController {
  return {
    type: status.type,
    state: status.state,
    version: status.version,
    image: status.image,
    startedAt: status.startedAt,
    finishedAt: status.finishedAt,
    exitCode: status.exitCode,
    restarts: status.restarts,
    canUpdate: status.capabilities.update,
  };
}

const iso = (date: Date) => date.toISOString();

export function toApiChatLogEntry(message: ChatMessage): ApiChatLogEntry {
  return {
    id: message.id,
    login: message.login,
    nickName: message.nickName,
    message: message.message,
    // Whisper recipients stay hidden, as in the panel's chat log
    whisper: message.recipient !== null,
    createdAt: iso(message.createdAt),
  };
}

export function toApiPlayerSearchResult(
  player: PlayerSearchResult,
): ApiPlayerSearchResult {
  return {
    login: player.login,
    nickName: player.nickName,
    lastSeen: player.lastSeen ? iso(player.lastSeen) : null,
    lastServer: player.lastServer,
    online: player.online,
  };
}

export function toApiPlayerProfile(
  profile: PlayerProfile,
  recentMatches: ApiPlayerProfile["recentMatches"],
): ApiPlayerProfile {
  return {
    login: profile.login,
    nickName: profile.nickName,
    firstSeen: profile.firstSeen ? iso(profile.firstSeen) : null,
    lastSeen: profile.lastSeen ? iso(profile.lastSeen) : null,
    totalPlaytimeMs: profile.totalPlaytimeMs,
    nicknames: profile.nicknames.map((n) => ({
      nickName: n.nickName,
      firstSeen: iso(n.firstSeen),
      lastSeen: iso(n.lastSeen),
    })),
    servers: profile.servers.map((s) => ({
      ...s,
      firstSeen: iso(s.firstSeen),
      lastSeen: iso(s.lastSeen),
    })),
    stats: profile.stats,
    recentMatches,
    // Moderators are named by nickname only, as in the panel
    moderation: profile.moderation && {
      entries: profile.moderation.entries.slice(0, 50).map((e) => ({
        action: e.action,
        scope: e.scope,
        scopeId: e.scopeId,
        scopeName: e.scopeName,
        reason: e.reason,
        by: e.actor?.nickName ?? null,
        viaApi: e.viaApi,
        createdAt: iso(e.createdAt),
      })),
      groupBans: profile.moderation.groupBans.map((b) => ({
        groupId: b.groupId,
        groupName: b.groupName,
        reason: b.reason,
        expiresAt: b.expiresAt ? iso(b.expiresAt) : null,
        createdAt: iso(b.createdAt),
        by: b.bannedBy?.nickName ?? null,
      })),
    },
  };
}
