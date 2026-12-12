import { z } from "zod/v4";
import { WATCHDOG_ACTIONS, WATCHDOG_REASONS } from "../watchdog";
import { defineEndpoint } from "./endpoint";
import { dataOf, mapUid, resourceId, serverParams } from "./schemas";

// Status, health watchdog and status page endpoints (#406); kept apart to ease parallel work

export const ServerStatusSchema = z
  .object({
    id: resourceId,
    online: z.boolean(),
    connectedAt: z.iso.datetime().nullable().meta({
      description: "When the panel connected to the server; null while offline",
    }),
    name: z.string().meta({
      description:
        "The dedicated server's name with Trackmania formatting, or the panel name while offline",
    }),
    plainName: z.string().meta({ description: "name without formatting" }),
    playerCount: z
      .int()
      .meta({ description: "Connected players, not spectating" }),
    spectatorCount: z.int(),
    maxPlayers: z.int().nullable(),
    maxSpectators: z.int().nullable(),
    map: z
      .object({
        uid: mapUid,
        name: z.string().meta({ description: "May contain formatting tags" }),
        plainName: z.string(),
        author: z.string(),
        authorTime: z.int().nullable(),
        thumbnailUrl: z.string().nullable(),
      })
      .nullable(),
    mode: z.string().nullable().meta({ example: "Time Attack" }),
    joinLink: z.string().nullable().meta({
      description:
        "Only for keys that also have settings:read; contains the server password when one is set",
      example: "#qjoin=login@Trackmania",
    }),
    updatedAt: z.iso.datetime().meta({
      description: "When the status was read; it may be up to 10 seconds old",
    }),
  })
  .meta({ id: "ServerStatus" });

const watchdogFields = {
  enabled: z.boolean(),
  action: z.enum(WATCHDOG_ACTIONS).meta({
    description:
      "notify reports only; restart and powercycle need a linked cloud machine",
  }),
  pingTimeoutSec: z.int().min(2).max(60),
  pingFailures: z.int().min(1).max(20),
  offlineSec: z
    .int()
    .min(0)
    .max(86_400)
    .meta({ description: "0 turns it off" }),
  callbackSilenceSec: z
    .int()
    .min(0)
    .max(86_400)
    .meta({ description: "0 turns it off" }),
  playerStallSec: z
    .int()
    .min(0)
    .max(86_400)
    .meta({ description: "0 turns it off" }),
  maxAttempts: z.int().min(1).max(10),
  backoffSec: z.int().min(30).max(3600),
  hetznerProjectId: resourceId.nullable().meta({
    description: "Cloud project of the machine to recover",
  }),
  cloudServerId: z.string().max(128).nullable().meta({
    description:
      "Machine to recover: Hetzner server ID, EC2 instance ID or name",
  }),
  tmServerNumber: z.int().min(0).max(64).nullable().meta({
    description: "Trackmania server number on the machine, for restart",
  }),
};

export const WatchdogSettingsSchema = z
  .object(watchdogFields)
  .meta({ id: "WatchdogSettings" });

export const WatchdogSettingsChangesSchema = z
  .object(watchdogFields)
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, {
    message: "Change at least one setting",
    when: (payload) => payload.issues.length === 0,
  });

export const WatchdogEventSchema = z
  .object({
    id: z.string(),
    type: z.enum([
      "watchdog.unhealthy",
      "watchdog.recovering",
      "watchdog.recovered",
      "watchdog.gave_up",
      "watchdog.acknowledged",
    ]),
    occurredAt: z.iso.datetime(),
    reason: z.enum(WATCHDOG_REASONS).optional(),
    detail: z.string().optional(),
    action: z.enum(WATCHDOG_ACTIONS).optional(),
    attempt: z.int().optional(),
    maxAttempts: z.int().optional(),
    ok: z.boolean().optional(),
    error: z.string().optional(),
    attempts: z.int().optional(),
    downtimeMs: z.int().optional(),
  })
  .meta({ id: "WatchdogEvent" });

export const WatchdogEventsSchema = z
  .object({
    enabled: z.boolean().meta({ description: "Whether the watchdog is on" }),
    recorded: z.boolean().meta({
      description:
        "Always true: the panel keeps watchdog events for 30 days, whether or not a webhook subscribes",
    }),
    events: z.array(WatchdogEventSchema),
  })
  .meta({ id: "WatchdogEvents" });

const statusPageSections = {
  enabled: z.boolean(),
  showPlayers: z.boolean(),
  showLeaderboard: z.boolean(),
  showMatches: z.boolean(),
  showRecords: z.boolean(),
};

export const StatusPageSchema = z
  .object({
    ...statusPageSections,
    slug: z.string().nullable().meta({
      description: "Null until the page is saved for the first time",
    }),
    url: z.string().nullable().meta({
      description: "Public page URL, also when the page is off",
      example: "https://panel.example.com/status/abc",
    }),
  })
  .meta({ id: "StatusPage" });

export const StatusPageChangesSchema = z
  .object({
    ...statusPageSections,
    regenerateSlug: z.boolean().meta({
      description:
        "Give the page a new URL; the old URL, embeds and badges stop working",
    }),
  })
  .partial()
  .refine((changes) => Object.values(changes).some((v) => v !== undefined), {
    message: "Change at least one setting",
    when: (payload) => payload.issues.length === 0,
  });

export const getServerStatus = defineEndpoint({
  id: "getServerStatus",
  method: "get",
  path: "/servers/{serverId}/status",
  scope: "status:read",
  tag: "Status",
  summary: "Get a server's live status",
  description:
    "Online state, player counts, current map and mode. Served from a cache of about 10 seconds.",
  params: serverParams,
  status: 200,
  response: dataOf(ServerStatusSchema),
});

export const listServerStatuses = defineEndpoint({
  id: "listServerStatuses",
  method: "get",
  path: "/servers/status",
  scope: "status:read",
  tag: "Status",
  summary: "Get the live status of several servers",
  description:
    "Every server the key reaches, or the given ones. A server the key cannot reach answers 403.",
  query: z.object({
    ids: z
      .string()
      .optional()
      .transform((value, ctx) => {
        if (value === undefined) return undefined;
        const ids = [
          ...new Set(
            value
              .split(",")
              .map((id) => id.trim())
              .filter(Boolean),
          ),
        ];
        if (ids.length === 0 || ids.length > 50) {
          ctx.addIssue({ code: "custom", message: "Give 1 to 50 server IDs" });
          return z.NEVER;
        }
        if (!ids.every((id) => resourceId.safeParse(id).success)) {
          ctx.addIssue({ code: "custom", message: "Invalid server ID" });
          return z.NEVER;
        }
        return ids;
      })
      .meta({
        description:
          "Comma-separated server IDs; all reachable servers when left out",
      }),
  }),
  status: 200,
  response: dataOf(z.array(ServerStatusSchema)),
});

export const getWatchdog = defineEndpoint({
  id: "getWatchdog",
  method: "get",
  path: "/servers/{serverId}/watchdog",
  scope: "watchdog:read",
  tag: "Watchdog",
  summary: "Get the health watchdog settings",
  params: serverParams,
  status: 200,
  response: dataOf(WatchdogSettingsSchema),
});

export const updateWatchdog = defineEndpoint({
  id: "updateWatchdog",
  method: "put",
  path: "/servers/{serverId}/watchdog",
  scope: "watchdog:write",
  tag: "Watchdog",
  summary: "Change the health watchdog settings",
  description:
    "Settings left out keep their value. Keys cannot link a new cloud machine: pointing restart or powercycle at a different target needs a cloud project admin in the panel.",
  params: serverParams,
  body: WatchdogSettingsChangesSchema,
  status: 200,
  response: dataOf(WatchdogSettingsSchema),
});

export const listWatchdogEvents = defineEndpoint({
  id: "listWatchdogEvents",
  method: "get",
  path: "/servers/{serverId}/watchdog/events",
  scope: "watchdog:read",
  tag: "Watchdog",
  summary: "List recent watchdog events",
  description:
    "Newest first. The panel records every watchdog event and keeps them for 30 days.",
  params: serverParams,
  query: z.object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
  status: 200,
  response: dataOf(WatchdogEventsSchema),
});

export const acknowledgeWatchdog = defineEndpoint({
  id: "acknowledgeWatchdog",
  method: "post",
  path: "/servers/{serverId}/watchdog/acknowledge",
  scope: "watchdog:write",
  tag: "Watchdog",
  summary: "Acknowledge the ongoing watchdog incident",
  description:
    "Stops further recovery attempts and alerts for the current incident; the recovered event still follows, and a new incident after recovery alerts again. Responds 409 when no incident is ongoing. Acknowledging again is a no-op.",
  params: serverParams,
  status: 204,
});

export const getStatusPage = defineEndpoint({
  id: "getStatusPage",
  method: "get",
  path: "/servers/{serverId}/status-page",
  scope: "status:read",
  tag: "Status",
  summary: "Get the public status page settings and link",
  params: serverParams,
  status: 200,
  response: dataOf(StatusPageSchema),
});

export const updateStatusPage = defineEndpoint({
  id: "updateStatusPage",
  method: "put",
  path: "/servers/{serverId}/status-page",
  scope: "settings:write",
  tag: "Status",
  summary: "Change the public status page",
  description:
    "Settings left out keep their value. The first save creates the page and its link.",
  params: serverParams,
  body: StatusPageChangesSchema,
  status: 200,
  response: dataOf(StatusPageSchema),
});

export const statusEndpoints = [
  getServerStatus,
  listServerStatuses,
  getWatchdog,
  updateWatchdog,
  listWatchdogEvents,
  acknowledgeWatchdog,
  getStatusPage,
  updateStatusPage,
] as const;

export type ApiServerStatus = z.input<typeof ServerStatusSchema>;
export type ApiWatchdogSettings = z.output<typeof WatchdogSettingsSchema>;
export type ApiStatusPage = z.output<typeof StatusPageSchema>;
