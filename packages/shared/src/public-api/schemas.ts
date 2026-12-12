import { z } from "zod/v4";
import {
  MAX_INTERVAL_MINUTES,
  SCHEDULED_TASK_STATUSES,
  SCHEDULED_TASK_TYPES,
} from "../scheduled-tasks";
import { SNAPSHOT_SECTIONS, SNAPSHOT_TRIGGERS } from "../snapshots";
import { WEBHOOK_EVENTS, WEBHOOK_TYPES } from "../webhooks";

// Same rule as the web's assertResourceId: no empty IDs, nothing that changes a path
export const resourceId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/)
  .meta({
    description: "Resource ID",
    example: "3f1c2a9e-8d4b-4c4e-9b7a-1f2e3d4c5b6a",
  });

// Fake players have logins such as *fakeplayer1*
export const playerLogin = z
  .string()
  .regex(/^[A-Za-z0-9_*-]{1,64}$/)
  .meta({
    description: "Trackmania account login",
    example: "v8XxSOkeTqy7tw8DGcZd0Q",
  });

export const mapUid = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/)
  .meta({ description: "Map UID", example: "Tp9Ozi0W0DMRwv1MJHTtD6cTgw0" });

// A path below the server's Maps folder; the dedicated server resolves it from there
export const mapFileName = z
  .string()
  .max(255)
  .regex(/^(?!\/)(?!.*(^|\/)\.{1,2}(\/|$))[^\\:*?"<>|]+\.Map\.Gbx$/i)
  .meta({
    description: "Path below the server's Maps folder",
    example: "Downloaded/Spring 2026 - 01.Map.Gbx",
  });

// A list of map UIDs in a new order; it must hold exactly the current entries
export const uidOrderBody = z.object({
  uids: z.array(mapUid).min(1).max(1000),
});

const time = z.int().meta({ description: "Time in milliseconds; -1 is a DNF" });
const medal = z.int().meta({ description: "Medal time in milliseconds" });

export const serverParams = z.object({ serverId: resourceId });

export const ApiErrorSchema = z
  .object({
    error: z.object({
      code: z.string().meta({ example: "Unauthorized" }),
      message: z.string(),
      issues: z
        .array(z.object({ path: z.string(), message: z.string() }))
        .optional()
        .meta({ description: "Validation problems, for 400 responses" }),
    }),
  })
  .meta({ id: "Error" });

export const ServerSchema = z
  .object({
    id: resourceId,
    name: z.string(),
    description: z.string(),
  })
  .meta({ id: "Server" });

export const PlayerSchema = z
  .object({
    login: z.string(),
    nickName: z.string().meta({
      description: "Display name, may contain Trackmania formatting tags",
    }),
    playerId: z.int(),
    teamId: z.int().meta({ description: "-1 without teams" }),
    spectator: z.boolean(),
  })
  .meta({ id: "Player" });

export const ListedPlayerSchema = z
  .object({
    login: z.string(),
    nickName: z.string().meta({
      description:
        "Display name, or - when the server does not know the player",
    }),
  })
  .meta({ id: "ListedPlayer" });

// Same rule as the web's validateListFilename, which checks it again
export const listFileBody = z.object({
  filename: z
    .string()
    .max(255)
    .regex(/^(?!\/)(?!.*(^|\/)\.{1,2}(\/|$))[\w .\/-]+\.(txt|xml)$/i)
    .meta({
      description: "Relative .txt or .xml file on the dedicated server",
      example: "blacklist.txt",
    }),
});

export const MapSummarySchema = z
  .object({
    uid: z.string(),
    name: z
      .string()
      .meta({ description: "May contain Trackmania formatting tags" }),
  })
  .meta({ id: "MapSummary" });

export const MapSchema = MapSummarySchema.extend({
  fileName: z.string(),
  author: z.string().meta({ description: "Author login" }),
  authorNickname: z.string(),
  medals: z.object({
    author: medal,
    gold: medal,
    silver: medal,
    bronze: medal,
  }),
}).meta({ id: "Map" });

export const CurrentMapsSchema = z
  .object({ current: MapSchema, next: MapSchema })
  .meta({ id: "CurrentMaps" });

export const JukeboxEntrySchema = z
  .object({
    map: MapSchema,
    queuedBy: z.object({ login: z.string(), displayName: z.string() }),
    queuedAt: z.iso.datetime(),
  })
  .meta({ id: "JukeboxEntry" });

const currentAndNext = <S extends z.ZodType>(value: S) =>
  z.object({
    current: value,
    next: value.meta({ description: "Takes effect on the next map" }),
  });

export const GameSchema = z
  .object({
    script: currentAndNext(z.string()).meta({
      description: "Game mode script",
    }),
    showOpponents: currentAndNext(z.int()).meta({
      description:
        "Forced opponent visibility; 0 keeps the players' choice, 1 shows all",
    }),
  })
  .meta({ id: "Game" });

const scriptDescription = z.object({
  name: z.string(),
  description: z.string(),
  type: z.string(),
  default: z.string(),
});

export const ScriptInfoSchema = z
  .object({
    name: z.string(),
    description: z.string(),
    version: z.string(),
    compatibleMapTypes: z.string(),
    settings: z.array(scriptDescription),
    commands: z.array(scriptDescription),
  })
  .meta({ id: "ScriptInfo" });

export const scriptSettingValue = z.union([
  z.string(),
  z.number(),
  z.boolean(),
]);

export const ScriptSettingsSchema = z
  .record(z.string(), scriptSettingValue)
  .meta({ id: "ScriptSettings", example: { S_TimeLimit: 300 } });

export const pointsType = z.enum(["round", "map", "match"]);

const visibility = z.enum(["visible", "hidden", "hiddenFromNations"]);

const settingsShape = {
  name: z.string(),
  comment: z.string(),
  password: z.string().meta({ description: "Empty for none" }),
  spectatorPassword: z.string().meta({ description: "Empty for none" }),
  maxPlayers: z.int().meta({ description: "Takes effect on the next map" }),
  maxSpectators: z.int().meta({ description: "Takes effect on the next map" }),
  keepPlayerSlots: z.boolean(),
  visibility,
  callVoteTimeout: z.int().meta({ description: "Seconds" }),
  callVoteRatio: z.number().meta({
    description: "Percentage of votes needed to pass; -1 disables votes",
  }),
  autoSaveReplays: z.boolean(),
  horns: z.boolean().meta({ description: "Whether players can use horns" }),
  serviceAnnounces: z.boolean(),
  profileSkins: z.boolean(),
  mapDownload: z.boolean().meta({
    description: "Whether players can download the server's maps",
  }),
  downloadRate: z.int().meta({ description: "Kbps" }),
  uploadRate: z.int().meta({ description: "Kbps" }),
  helpCommand: z.boolean().meta({
    description:
      "Whether the panel's /help chat command is on; it can also be off because a server controller has it",
  }),
};

export const ServerSettingsSchema = z
  .object(settingsShape)
  .meta({ id: "ServerSettings" });

// The limits of the panel's settings form; fields left out keep their value
export const ServerSettingsChangesSchema = z
  .object({
    ...settingsShape,
    name: z.string().trim().min(1).max(255),
    comment: z.string().max(1000),
    password: z.string().max(255),
    spectatorPassword: z.string().max(255),
    maxPlayers: settingsShape.maxPlayers.min(0).max(255),
    maxSpectators: settingsShape.maxSpectators.min(0).max(255),
    callVoteTimeout: settingsShape.callVoteTimeout.min(0).max(255),
    callVoteRatio: settingsShape.callVoteRatio.min(-1).max(100),
    downloadRate: settingsShape.downloadRate.min(1),
    uploadRate: settingsShape.uploadRate.min(1),
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, {
    message: "Change at least one setting",
    // Only when the fields themselves are valid, so a bad value isn't reported as no change
    when: (payload) => payload.issues.length === 0,
  });

const pluginVersion = z.object({
  version: z.string(),
  capabilities: z.array(z.string()).meta({
    description: "What the version may do; accept them to install it",
  }),
  yanked: z.boolean().meta({ description: "Withdrawn from the marketplace" }),
});

export const InstalledPluginSchema = z
  .object({
    id: resourceId,
    slug: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    author: z.string().nullable(),
    source: z.enum(["marketplace", "upload"]),
    version: z.string(),
    enabled: z.boolean(),
    yanked: z.boolean(),
    grantedCapabilities: z.array(z.string()),
    config: z.record(z.string(), z.unknown()).meta({
      description: "Secrets are left out",
    }),
    setSecrets: z.array(z.string()).meta({
      description: "Secret settings that have a value",
    }),
    update: pluginVersion.nullable().meta({
      description:
        "The newest version, when it is newer than the installed one",
    }),
    versions: z.array(pluginVersion),
  })
  .meta({ id: "InstalledPlugin" });

export const ServerScriptPluginSchema = z
  .object({
    name: z.string().meta({ description: "Empty when none is loaded" }),
    settings: z.array(scriptDescription),
    values: ScriptSettingsSchema,
  })
  .meta({ id: "ServerScriptPlugin" });

// Relative to the server's UserData folder; never absolute, never leaving it
export const userDataPath = z
  .string()
  .max(1024)
  .regex(/^(?![\\/])(?!.*\/\/)(?!.*(^|\/)\.{1,2}(\/|$))[^\\]*$/)
  .meta({
    description: "Path relative to the server's UserData folder",
    example: "Maps/Downloaded",
  });

export const FileEntrySchema = z
  .object({
    name: z.string(),
    path: z.string().meta({ description: "Relative to UserData" }),
    isDir: z.boolean(),
    size: z.int().nullable().meta({ description: "Bytes" }),
    lastModified: z.iso.datetime().nullable(),
  })
  .meta({ id: "FileEntry" });

export const MatchSchema = z
  .object({
    id: resourceId,
    mode: z.string().meta({ description: "Game mode script name" }),
    map: MapSummarySchema,
    recordCount: z.int(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: "Match" });

export const MatchRecordSchema = z
  .object({
    login: z.string().nullable(),
    nickName: z.string().nullable(),
    time,
    round: z.int().nullable(),
    points: z.int().nullable(),
  })
  .meta({ id: "MatchRecord" });

export const MatchDetailSchema = MatchSchema.extend({
  records: z.array(MatchRecordSchema),
}).meta({ id: "MatchDetail" });

export const AuditLogSchema = z
  .object({
    id: resourceId,
    action: z.string().meta({ example: "server.settings.edit" }),
    actor: z
      .object({ login: z.string(), nickName: z.string() })
      .nullable()
      .meta({
        description: "Panel user who made the change; null when unknown",
      }),
    via: z.string().nullable().meta({
      description: "Name of the API key the change came through, if any",
    }),
    details: z.unknown().meta({
      description:
        "What changed; values under secret-looking keys are redacted",
    }),
    error: z.string().nullable().meta({ description: "Set when it failed" }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: "AuditLog" });

export const AuditLogEntrySchema = AuditLogSchema.extend({
  target: z
    .object({
      type: z.string().meta({ example: "server" }),
      id: z.string(),
    })
    .meta({
      description: "What the entry is about: a server, group or project",
    }),
}).meta({ id: "AuditLogEntry" });

// Relative to the server's Maps folder, like the panel's scheduled task form
const taskMatchSettingsFile = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .regex(/\.txt$/i)
  .meta({ example: "MatchSettings/tracklist.txt" });

export const ScheduledTaskActionSchema = z
  .discriminatedUnion("type", [
    z.object({ type: z.literal("restartMap"), params: z.strictObject({}) }),
    z.object({
      type: z.literal("loadMatchSettings"),
      params: z.strictObject({ filename: taskMatchSettingsFile }),
    }),
    z.object({
      type: z.literal("saveMatchSettings"),
      params: z.strictObject({
        filename: taskMatchSettingsFile.meta({
          description: "{date} and {time} are filled in when the task runs",
        }),
      }),
    }),
    z.object({
      type: z.literal("chatMessage"),
      params: z.strictObject({ message: z.string().trim().min(1).max(500) }),
    }),
  ])
  .meta({ id: "ScheduledTaskAction" });

export const ScheduledTaskScheduleSchema = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("cron"),
      cron: z.string().trim().max(100).meta({
        description: "5 fields: minute hour day-of-month month day-of-week",
        example: "0 20 * * 5",
      }),
      timezone: z
        .string()
        .trim()
        .min(1)
        .max(64)
        .meta({ example: "Europe/Amsterdam" }),
    }),
    z.object({
      kind: z.literal("interval"),
      minutes: z.int().min(1).max(MAX_INTERVAL_MINUTES),
    }),
  ])
  .meta({ id: "ScheduledTaskSchedule" });

export const ScheduledTaskInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  action: ScheduledTaskActionSchema,
  schedule: ScheduledTaskScheduleSchema,
  enabled: z.boolean().default(true),
});

export const ScheduledTaskSchema = z
  .object({
    id: resourceId,
    name: z.string(),
    action: z.object({
      type: z.enum(SCHEDULED_TASK_TYPES),
      params: z.record(z.string(), z.unknown()),
    }),
    schedule: ScheduledTaskScheduleSchema.nullable().meta({
      description: "Null when the stored schedule is no longer valid",
    }),
    enabled: z.boolean(),
    nextRunAt: z.iso.datetime().nullable(),
    lastRun: z
      .object({
        at: z.iso.datetime(),
        status: z.enum(SCHEDULED_TASK_STATUSES).nullable(),
        error: z.string().nullable(),
        durationMs: z.int().nullable(),
      })
      .nullable()
      .meta({ description: "Null when the task has not run yet" }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: "ScheduledTask" });

export const snapshotSections = z
  .array(z.enum(SNAPSHOT_SECTIONS))
  .min(1)
  .max(SNAPSHOT_SECTIONS.length);

export const SnapshotSummarySchema = z
  .object({
    id: resourceId,
    name: z.string(),
    trigger: z.enum(SNAPSHOT_TRIGGERS).meta({
      description: "auto: taken by the panel before a bulk change",
    }),
    reason: z.string().nullable(),
    createdAt: z.iso.datetime(),
    createdBy: z.string().nullable(),
  })
  .meta({ id: "SnapshotSummary" });

const snapshotScalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const snapshotMap = z.object({
  file: z.string(),
  uid: z.string(),
  name: z.string(),
});

export const SnapshotSchema = SnapshotSummarySchema.extend({
  data: z
    .object({
      version: z.int(),
      server: z.record(z.string(), snapshotScalar),
      game: z.object({
        script: z.string(),
        settings: z.record(z.string(), snapshotScalar),
      }),
      maps: z.array(snapshotMap),
      plugins: z.array(
        z.object({
          pluginId: z.string(),
          slug: z.string(),
          enabled: z.boolean(),
          version: z.string().nullable(),
          config: z.record(z.string(), z.unknown()).nullable(),
        }),
      ),
    })
    .meta({
      description:
        "Passwords are never stored; secret plugin settings read [redacted]",
    }),
}).meta({ id: "Snapshot" });

const valueChange = z.object({
  key: z.string(),
  before: z.unknown(),
  after: z.unknown(),
});

export const SnapshotComparisonSchema = z
  .object({
    from: z.object({ id: z.string(), name: z.string() }),
    to: z.object({ id: z.string(), name: z.string() }),
    diff: z.object({
      server: z.array(valueChange),
      game: z.array(valueChange),
      maps: z.object({
        added: z.array(snapshotMap),
        removed: z.array(snapshotMap),
        changed: z.array(snapshotMap).meta({
          description: "Same file, another map; the map in `to`",
        }),
        reordered: z.boolean(),
      }),
      plugins: z.array(
        z.object({
          pluginId: z.string(),
          slug: z.string(),
          kind: z.enum(["added", "removed", "changed"]),
          changes: z.array(valueChange),
        }),
      ),
    }),
  })
  .meta({ id: "SnapshotComparison" });

export const SnapshotApplyResultSchema = z
  .object({
    warnings: z.array(z.string()).meta({
      description: "What could not be applied; empty when everything was",
    }),
    results: z
      .array(
        z.object({
          section: z.enum(SNAPSHOT_SECTIONS),
          status: z.enum(["done", "warning", "offline", "failed"]),
          messages: z.array(z.string()),
        }),
      )
      .optional()
      .meta({ description: "Per section, for clones" }),
  })
  .meta({ id: "SnapshotApplyResult" });

export const webhookEvent = z.enum(WEBHOOK_EVENTS);

export const WebhookSchema = z
  .object({
    id: resourceId,
    name: z.string(),
    type: z.enum(WEBHOOK_TYPES).meta({
      description: "discord posts an embed; generic posts signed JSON",
    }),
    url: z.string().meta({
      description:
        "Scheme and host only; the full URL is never returned because its path often holds a token",
      example: "https://discord.com/…",
    }),
    hasSecret: z
      .boolean()
      .meta({ description: "Generic webhooks sign every delivery" }),
    events: z.array(webhookEvent),
    enabled: z.boolean(),
    target: z.object({
      type: z.enum(["server", "group"]),
      id: resourceId,
      name: z.string(),
    }),
    clientId: z.string().nullable().meta({
      description: "OAuth client that created it, null for keys and the panel",
    }),
    createdAt: z.iso.datetime(),
    lastDelivery: z
      .object({ status: z.string(), createdAt: z.iso.datetime() })
      .nullable(),
  })
  .meta({ id: "Webhook" });

export const CreatedWebhookSchema = WebhookSchema.extend({
  secret: z.string().nullable().meta({
    description:
      "Signing secret of a generic webhook. Shown only in this response; null for Discord.",
  }),
}).meta({ id: "CreatedWebhook" });

export const RotatedWebhookSecretSchema = z
  .object({
    secret: z.string().meta({
      description:
        "The new signing secret. Shown only in this response; the old one stops working at once.",
    }),
  })
  .meta({ id: "RotatedWebhookSecret" });

export const WebhookTestResultSchema = z
  .object({
    ok: z.boolean(),
    status: z.int().nullable().meta({ description: "HTTP status, if any" }),
    error: z.string().nullable(),
    durationMs: z.number(),
  })
  .meta({ id: "WebhookTestResult" });

export const PaginationSchema = z
  .object({
    page: z.int().min(1),
    pageSize: z.int().min(1),
    total: z.int().min(0),
  })
  .meta({ id: "Pagination" });

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export function dataOf<S extends z.ZodType>(schema: S) {
  return z.object({ data: schema });
}

export function pageOf<S extends z.ZodType>(item: S) {
  return z.object({ data: z.array(item), pagination: PaginationSchema });
}

export type ApiServer = z.output<typeof ServerSchema>;
export type ApiPlayer = z.output<typeof PlayerSchema>;
export type ApiListedPlayer = z.output<typeof ListedPlayerSchema>;
export type ApiMap = z.output<typeof MapSchema>;
export type ApiCurrentMaps = z.output<typeof CurrentMapsSchema>;
export type ApiJukeboxEntry = z.output<typeof JukeboxEntrySchema>;
export type ApiGame = z.output<typeof GameSchema>;
export type ApiScriptInfo = z.output<typeof ScriptInfoSchema>;
export type ApiServerSettings = z.output<typeof ServerSettingsSchema>;
export type ApiServerSettingsChanges = z.output<
  typeof ServerSettingsChangesSchema
>;
export type ApiInstalledPlugin = z.output<typeof InstalledPluginSchema>;
export type ApiServerScriptPlugin = z.output<typeof ServerScriptPluginSchema>;
export type ApiFileEntry = z.output<typeof FileEntrySchema>;
export type ApiMatch = z.output<typeof MatchSchema>;
export type ApiMatchDetail = z.output<typeof MatchDetailSchema>;
export type ApiAuditLog = z.output<typeof AuditLogSchema>;
export type ApiAuditLogEntry = z.output<typeof AuditLogEntrySchema>;
export type ApiScheduledTask = z.output<typeof ScheduledTaskSchema>;
export type ApiSnapshotSummary = z.output<typeof SnapshotSummarySchema>;
export type ApiWebhook = z.input<typeof WebhookSchema>;
export type ApiErrorBody = z.output<typeof ApiErrorSchema>;

export const PanelMetaSchema = z
  .object({
    name: z.string().meta({ example: "TMControlPanel" }),
    version: z
      .string()
      .meta({ description: "Panel release", example: "1.4.1" }),
    apiVersion: z.string().meta({
      description: "Version of the /api/v1 contract",
      example: "1.0.0",
    }),
    scopes: z
      .array(z.string())
      .meta({ description: "API key scopes this panel supports" }),
    oauth: z.object({ metadataUrl: z.string() }).nullable().meta({
      description:
        "OAuth authorization server metadata; null while the panel offers no OAuth",
    }),
    discordBot: z.object({
      enabled: z.boolean(),
      url: z
        .string()
        .nullable()
        .meta({ description: "Discord bot service this panel accepts" }),
    }),
    branding: z.object({
      name: z.string(),
      iconUrl: z
        .string()
        .meta({ description: "Absolute URL of the panel icon" }),
    }),
  })
  .meta({ id: "PanelMeta" });
