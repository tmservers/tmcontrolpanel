import { z } from "zod/v4";
import { defineEndpoint } from "./endpoint";
import {
  dataOf,
  mapUid,
  MatchDetailSchema,
  pageOf,
  paginationQuery,
  playerLogin,
  resourceId,
  serverParams,
} from "./schemas";

// Records, players, chat log and Trackmania Exchange search (#412); kept apart to ease parallel work

const time = z.int().meta({ description: "Time in milliseconds" });

export const MapRecordSchema = z
  .object({
    rank: z.int().min(1),
    nickName: z.string().nullable(),
    time,
    achievedAt: z.iso.datetime().meta({ description: "When the time was set" }),
  })
  .meta({ id: "MapRecord" });

export const PlayerMapRecordSchema = z
  .object({
    mapUid,
    rank: z.int().min(1),
    rankedPlayers: z
      .int()
      .min(1)
      .meta({ description: "Players with a finished time on the map" }),
    time,
    achievedAt: z.iso.datetime(),
  })
  .meta({ id: "PlayerMapRecord" });

export const PlayerSearchResultSchema = z
  .object({
    login: playerLogin,
    nickName: z.string(),
    lastSeen: z.iso.datetime().nullable(),
    lastServer: z.object({ id: resourceId, name: z.string() }).nullable(),
    online: z.boolean(),
  })
  .meta({ id: "PlayerSearchResult" });

const ModerationEntrySchema = z
  .object({
    action: z.string().meta({ example: "server.players.kick" }),
    scope: z.enum(["server", "group"]),
    scopeId: resourceId,
    scopeName: z.string(),
    reason: z.string().nullable(),
    by: z.string().nullable().meta({
      description: "Nickname of the moderator; null for the system",
    }),
    viaApi: z.boolean(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: "PlayerModerationEntry" });

export const PlayerProfileSchema = z
  .object({
    login: playerLogin,
    nickName: z.string().nullable(),
    firstSeen: z.iso.datetime().nullable(),
    lastSeen: z.iso.datetime().nullable(),
    totalPlaytimeMs: z.int().min(0),
    nicknames: z.array(
      z.object({
        nickName: z.string(),
        firstSeen: z.iso.datetime(),
        lastSeen: z.iso.datetime(),
      }),
    ),
    servers: z.array(
      z.object({
        serverId: resourceId,
        serverName: z.string(),
        playtimeMs: z.int().min(0),
        sessions: z.int().min(1),
        firstSeen: z.iso.datetime(),
        lastSeen: z.iso.datetime(),
        online: z.boolean(),
        deleted: z.boolean(),
      }),
    ),
    stats: z.object({ records: z.int(), matches: z.int() }),
    recentMatches: z
      .array(
        z.object({
          id: resourceId,
          serverId: resourceId,
          mode: z.string(),
          map: z.object({ uid: mapUid, name: z.string() }),
          createdAt: z.iso.datetime(),
        }),
      )
      .meta({
        description: "Latest 10 recorded matches the player took part in",
      }),
    moderation: z
      .object({
        entries: z.array(ModerationEntrySchema),
        groupBans: z.array(
          z.object({
            groupId: resourceId,
            groupName: z.string(),
            reason: z.string(),
            expiresAt: z.iso.datetime().nullable(),
            createdAt: z.iso.datetime(),
            by: z.string().nullable(),
          }),
        ),
      })
      .nullable()
      .meta({
        description:
          "Only when the caller moderates one of the player's servers or groups; the latest 50 entries",
      }),
  })
  .meta({ id: "PlayerProfile" });

export const ChatLogEntrySchema = z
  .object({
    id: resourceId,
    login: z.string(),
    nickName: z.string().meta({ description: "May contain formatting tags" }),
    message: z.string(),
    whisper: z.boolean().meta({
      description:
        "Sent to one player instead of everyone; the recipient is not shown",
    }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: "ChatLogEntry" });

const tmxTag = z.object({ id: z.int(), name: z.string() });

export const TmxMapSchema = z
  .object({
    mapId: z.int().meta({ description: "Trackmania Exchange map ID" }),
    uid: z.string().nullable(),
    name: z.string().meta({ description: "May contain formatting tags" }),
    authors: z.array(z.object({ name: z.string(), role: z.string() })),
    awards: z.int(),
    tags: z.array(tmxTag),
    medals: z
      .object({
        author: z.int(),
        gold: z.int(),
        silver: z.int(),
        bronze: z.int(),
      })
      .nullable(),
    url: z
      .string()
      .meta({ example: "https://trackmania.exchange/mapshow/1234" }),
  })
  .meta({ id: "TmxMap" });

export const TmxMappackSchema = z
  .object({
    mappackId: z.int(),
    name: z.string(),
    description: z.string().nullable(),
    mapCount: z.int(),
    owner: z.string().nullable(),
    tags: z.array(tmxTag),
    url: z
      .string()
      .meta({ example: "https://trackmania.exchange/mappack/view/12" }),
  })
  .meta({ id: "TmxMappack" });

const tmxSearchQuery = z.object({
  name: z.string().trim().max(100).optional(),
  tags: z.string().max(200).optional().meta({
    description:
      "Comma-separated tag names or IDs, e.g. Race,Tech; see /tmx/tags",
  }),
  after: z.coerce
    .number()
    .int()
    .min(0)
    .optional()
    .meta({ description: "next of the previous page" }),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

// TMX pages by the last ID it returned, so the next page is a cursor and not a page number
const tmxPage = <S extends z.ZodType>(item: S) =>
  z.object({
    data: z.array(item),
    more: z.boolean(),
    next: z.int().nullable().meta({
      description: "Pass as after to get the next page; null on the last page",
    }),
  });

export const getMapLeaderboard = defineEndpoint({
  id: "getMapLeaderboard",
  method: "get",
  path: "/servers/{serverId}/maps/{mapUid}/records",
  scope: "records:read",
  tag: "Records",
  summary: "Get a map's leaderboard on this server",
  description:
    "Each player's best finished time on the server, fastest first. Players are shown by nickname only, like the panel's records.",
  params: serverParams.extend({ mapUid }),
  query: paginationQuery,
  status: 200,
  response: pageOf(MapRecordSchema),
});

export const getPlayerMapRecord = defineEndpoint({
  id: "getPlayerMapRecord",
  method: "get",
  path: "/servers/{serverId}/maps/{mapUid}/records/{login}",
  scope: "records:read",
  tag: "Records",
  summary: "Get a player's personal best on a map",
  description: "Answers 404 when the player has no finished time on the map.",
  params: serverParams.extend({ mapUid, login: playerLogin }),
  status: 200,
  response: dataOf(PlayerMapRecordSchema),
});

export const searchPlayers = defineEndpoint({
  id: "searchPlayers",
  method: "get",
  path: "/players",
  scope: "players:read",
  tag: "Players",
  summary: "Search players seen on the servers this key can reach",
  description:
    "Matches logins and nicknames. Without a query it lists the most recently seen players. Returns at most limit players.",
  query: z.object({
    query: z.string().trim().max(64).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
  status: 200,
  response: dataOf(z.array(PlayerSearchResultSchema)),
});

export const getPlayerProfile = defineEndpoint({
  id: "getPlayerProfile",
  method: "get",
  path: "/players/{login}",
  scope: "records:read",
  tag: "Players",
  summary: "Get a player's profile",
  description:
    "Nicknames, playtime, first and last seen per server, records and matches. Moderation history is only included when the key's user moderates one of the player's servers or groups. Limited to the servers and groups this key can reach.",
  params: z.object({ login: playerLogin }),
  status: 200,
  response: dataOf(PlayerProfileSchema),
});

export const listChatLog = defineEndpoint({
  id: "listChatLog",
  method: "get",
  path: "/servers/{serverId}/chat/log",
  scope: "chat:read",
  tag: "Chat",
  summary: "Search the chat log, newest first",
  description:
    "Needs a moderator or admin and the server's chat log turned on in its settings (409 ChatLogDisabled otherwise). Messages older than the log's retention are not returned. Pages by cursor: pass nextCursor as cursor to get older messages.",
  params: serverParams,
  query: z.object({
    login: playerLogin.optional(),
    text: z.string().trim().min(1).max(100).optional().meta({
      description: "Messages containing this text",
    }),
    from: z.iso.datetime().optional(),
    to: z.iso.datetime().optional(),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }),
  status: 200,
  response: z.object({
    data: z.array(ChatLogEntrySchema),
    nextCursor: z.string().nullable(),
  }),
});

export const getLatestMatch = defineEndpoint({
  id: "getLatestMatch",
  method: "get",
  path: "/servers/{serverId}/matches/latest",
  scope: "matches:read",
  tag: "Matches",
  summary: "Get the latest recorded match with its records",
  description: "Answers 404 when the server has no recorded matches.",
  params: serverParams,
  status: 200,
  response: dataOf(MatchDetailSchema),
});

export const searchTmxMaps = defineEndpoint({
  id: "searchTmxMaps",
  method: "get",
  path: "/tmx/maps",
  scope: "maps:read",
  tag: "Trackmania Exchange",
  summary: "Search maps on Trackmania Exchange",
  description:
    "A cached, rate limited proxy of the panel's Trackmania Exchange search, newest first. Add a found map with POST /servers/{serverId}/maps/tmx.",
  query: tmxSearchQuery.extend({
    author: z.string().trim().max(100).optional(),
  }),
  status: 200,
  response: tmxPage(TmxMapSchema),
});

export const searchTmxMappacks = defineEndpoint({
  id: "searchTmxMappacks",
  method: "get",
  path: "/tmx/mappacks",
  scope: "maps:read",
  tag: "Trackmania Exchange",
  summary: "Search map packs on Trackmania Exchange",
  description: "A cached, rate limited proxy of the panel's search.",
  query: tmxSearchQuery,
  status: 200,
  response: tmxPage(TmxMappackSchema),
});

export const listTmxTags = defineEndpoint({
  id: "listTmxTags",
  method: "get",
  path: "/tmx/tags",
  scope: "maps:read",
  tag: "Trackmania Exchange",
  summary: "List Trackmania Exchange map tags",
  status: 200,
  response: dataOf(z.array(tmxTag)),
});

export const recordsEndpoints = [
  getMapLeaderboard,
  getPlayerMapRecord,
  searchPlayers,
  getPlayerProfile,
  listChatLog,
  getLatestMatch,
  searchTmxMaps,
  searchTmxMappacks,
  listTmxTags,
] as const;

export type ApiMapRecord = z.input<typeof MapRecordSchema>;
export type ApiPlayerMapRecord = z.input<typeof PlayerMapRecordSchema>;
export type ApiPlayerSearchResult = z.input<typeof PlayerSearchResultSchema>;
export type ApiPlayerProfile = z.input<typeof PlayerProfileSchema>;
export type ApiChatLogEntry = z.input<typeof ChatLogEntrySchema>;
export type ApiTmxMap = z.input<typeof TmxMapSchema>;
export type ApiTmxMappack = z.input<typeof TmxMappackSchema>;
