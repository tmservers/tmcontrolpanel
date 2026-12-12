import { doServerActionWithAuth } from "@/lib/actions";
import type { Actor } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import {
  type Access,
  accessibleServerIds,
  moderatedGroupIds,
  moderatedServerIds,
} from "@/lib/server-access";
import {
  PaginationResponse,
  ServerError,
  ServerResponse,
} from "@/types/responses";
import { PaginationState } from "@tanstack/react-table";
import { Prisma } from "@tmcontrolpanel/db";
import "server-only";

// A session counts as online while the GBX heartbeat (5 min) keeps it fresh
const ONLINE_GRACE_MS = 12 * 60_000;
// Moderation entries are rare; scanning this many recent ones is enough and stays cheap
const AUDIT_SCAN = 1000;
const MAX_LOGIN_LENGTH = 64;

const PLAYER_ACTIONS = [
  "server.players.kick",
  "server.players.banlist.add",
  "server.players.banlist.remove",
  "server.players.blacklist.add",
  "server.players.blacklist.remove",
  "server.players.guestlist.add",
  "server.players.guestlist.remove",
  "server.players.spectator.set",
];
const GROUP_ACTIONS = ["group.bans.add", "group.bans.remove"];

export interface PlayerProfileServer {
  serverId: string;
  serverName: string;
  playtimeMs: number;
  sessions: number;
  firstSeen: Date;
  lastSeen: Date;
  online: boolean;
  // Playtime stays on the profile after its server is deleted
  deleted: boolean;
}

export interface PlayerProfileNickname {
  nickName: string;
  firstSeen: Date;
  lastSeen: Date;
}

export interface PlayerProfileRecord {
  id: string;
  time: number;
  round: number | null;
  points: number | null;
  createdAt: Date;
  mapId: string;
  mapName: string;
  mapUid: string;
  serverId: string | null;
  serverName: string | null;
  matchId: string | null;
  mode: string | null;
}

export interface PlayerModerationEntry {
  id: string;
  action: string;
  scope: "server" | "group";
  scopeId: string;
  scopeName: string;
  reason: string | null;
  actor: { login: string; nickName: string } | null;
  // Set when the entry came through the public API
  viaApi: boolean;
  createdAt: Date;
}

export interface PlayerGroupBan {
  groupId: string;
  groupName: string;
  reason: string;
  expiresAt: Date | null;
  createdAt: Date;
  bannedBy: { login: string; nickName: string } | null;
}

export interface PlayerChatEntry {
  id: string;
  serverId: string;
  serverName: string;
  nickName: string;
  message: string;
  recipient: string | null;
  createdAt: Date;
}

export interface PlayerProfile {
  login: string;
  nickName: string | null;
  firstSeen: Date | null;
  lastSeen: Date | null;
  totalPlaytimeMs: number;
  nicknames: PlayerProfileNickname[];
  servers: PlayerProfileServer[];
  stats: { records: number; matches: number };
  // null when the viewer moderates none of the player's servers or groups
  moderation: {
    entries: PlayerModerationEntry[];
    groupBans: PlayerGroupBan[];
  } | null;
  // Chat is moderator-only and paged separately through getPlayerChatPaginated
  canViewChat: boolean;
}

export function parseLogin(login: string): string {
  const value = login.trim();
  if (!value || value.length > MAX_LOGIN_LENGTH || /\s/.test(value)) {
    throw new ServerError("Invalid login", "ValidationError");
  }
  return value;
}

// Audit details are either { login, reason? } or the bare login
function auditTarget(details: Prisma.JsonValue): {
  login?: string;
  reason?: string;
} {
  if (typeof details === "string") return { login: details };
  if (details && typeof details === "object" && !Array.isArray(details)) {
    const login = typeof details.login === "string" ? details.login : undefined;
    const reason =
      typeof details.reason === "string" && details.reason
        ? details.reason
        : undefined;
    return { login, reason };
  }
  return {};
}

const inIds = (ids: string[] | null) => (ids ? { in: ids } : undefined);

// Everything known about one player, limited to the servers and groups the viewer can see
export async function getPlayerProfile(
  rawLogin: string,
): Promise<ServerResponse<PlayerProfile>> {
  return doServerActionWithAuth([], (session) =>
    profileFor(session, session.user.id, rawLogin),
  );
}

// The same profile for an actor, such as a public API key's; claims limit it to what the actor reaches
export function getPlayerProfileAs(
  actor: Actor,
  rawLogin: string,
): Promise<PlayerProfile> {
  return profileFor({ user: actor.claims }, actor.userId, rawLogin);
}

async function profileFor(
  session: Access,
  userId: string | null,
  rawLogin: string,
): Promise<PlayerProfile> {
  const login = parseLogin(rawLogin);
  const db = getClient();
  const visible = accessibleServerIds(session);
  const moderated = moderatedServerIds(session);
  const groups = moderatedGroupIds(session);

  // Deleted servers stay hidden, like everywhere else in the panel
  const servers = await db.servers.findMany({
    where: { deletedAt: null, id: inIds(visible) },
    select: { id: true, name: true },
  });
  const serverName = new Map(servers.map((s) => [s.id, s.name]));
  const serverIds = servers.map((s) => s.id);
  const modServerIds = serverIds.filter(
    (id) => !moderated || moderated.includes(id),
  );
  const canModerate = modServerIds.length > 0 || groups?.length !== 0;
  const deletedServers = await getDeletedServers(userId, visible === null);
  const deletedIds = new Set(deletedServers.map((s) => s.id));
  for (const s of deletedServers) serverName.set(s.id, s.name);

  const [sessions, user, recordCount, matchCount] = await Promise.all([
    db.playerSessions.findMany({
      where: { login, serverId: { in: [...serverIds, ...deletedIds] } },
      select: {
        serverId: true,
        nickName: true,
        connectedAt: true,
        lastSeenAt: true,
        endedAt: true,
      },
      orderBy: { connectedAt: "asc" },
    }),
    db.users.findUnique({
      where: { login },
      select: { nickName: true },
    }),
    db.records.count({
      where: { login, deletedAt: null, serverId: { in: serverIds } },
    }),
    db.matches.count({
      where: {
        deletedAt: null,
        serverId: { in: serverIds },
        records: { some: { login, deletedAt: null } },
      },
    }),
  ]);

  const now = Date.now();
  const perServer = new Map<string, PlayerProfileServer>();
  const nicknames = new Map<string, PlayerProfileNickname>();
  let totalPlaytimeMs = 0;
  for (const s of sessions) {
    const duration = Math.max(
      0,
      s.lastSeenAt.getTime() - s.connectedAt.getTime(),
    );
    totalPlaytimeMs += duration;
    const deleted = deletedIds.has(s.serverId);
    const online =
      !deleted &&
      s.endedAt === null &&
      now - s.lastSeenAt.getTime() < ONLINE_GRACE_MS;

    const server = perServer.get(s.serverId);
    if (server) {
      server.playtimeMs += duration;
      server.sessions += 1;
      if (s.lastSeenAt > server.lastSeen) server.lastSeen = s.lastSeenAt;
      server.online ||= online;
    } else {
      perServer.set(s.serverId, {
        serverId: s.serverId,
        serverName: serverName.get(s.serverId) ?? s.serverId,
        playtimeMs: duration,
        sessions: 1,
        firstSeen: s.connectedAt,
        lastSeen: s.lastSeenAt,
        online,
        deleted,
      });
    }

    const nick = nicknames.get(s.nickName);
    if (nick) {
      if (s.lastSeenAt > nick.lastSeen) nick.lastSeen = s.lastSeenAt;
    } else {
      nicknames.set(s.nickName, {
        nickName: s.nickName,
        firstSeen: s.connectedAt,
        lastSeen: s.lastSeenAt,
      });
    }
  }

  const byLastSeen = <T extends { lastSeen: Date }>(a: T, b: T) =>
    b.lastSeen.getTime() - a.lastSeen.getTime();
  const serverList = [...perServer.values()].sort(byLastSeen);
  const nicknameList = [...nicknames.values()].sort(byLastSeen);

  const moderation = canModerate
    ? await getModeration(login, modServerIds, groups, serverName)
    : null;

  return {
    login,
    nickName: nicknameList[0]?.nickName ?? user?.nickName ?? null,
    firstSeen: sessions[0]?.connectedAt ?? null,
    lastSeen: serverList[0]?.lastSeen ?? null,
    totalPlaytimeMs,
    nicknames: nicknameList,
    servers: serverList,
    stats: { records: recordCount, matches: matchCount },
    moderation,
    canViewChat: modServerIds.length > 0,
  };
}

// Deleted servers the viewer had access to before deletion; memberships outlive the soft delete
function getDeletedServers(userId: string | null, all: boolean) {
  // Guests have no memberships to outlive a deletion
  if (!userId && !all) return Promise.resolve([]);
  const id = userId ?? "";
  return getClient().servers.findMany({
    where: {
      deletedAt: { not: null },
      ...(!all && {
        OR: [
          { userServers: { some: { userId: id } } },
          {
            groupServers: {
              some: {
                group: {
                  deletedAt: null,
                  OR: [
                    { public: true },
                    { groupMembers: { some: { userId: id } } },
                  ],
                },
              },
            },
          },
        ],
      }),
    },
    select: { id: true, name: true },
  });
}

async function getModeration(
  login: string,
  serverIds: string[],
  groupIds: string[] | null,
  serverName: Map<string, string>,
): Promise<NonNullable<PlayerProfile["moderation"]>> {
  const db = getClient();
  const groupScope = inIds(groupIds);
  const [groupRows, serverLogs, groupLogs, bans] = await Promise.all([
    db.groups.findMany({
      where: { id: groupScope, deletedAt: null },
      select: { id: true, name: true },
    }),
    serverIds.length > 0
      ? db.auditLogs.findMany({
          where: {
            deletedAt: null,
            action: { in: PLAYER_ACTIONS },
            targetId: { in: serverIds },
          },
          select: auditSelect,
          orderBy: { createdAt: "desc" },
          take: AUDIT_SCAN,
        })
      : [],
    groupIds?.length === 0
      ? []
      : db.auditLogs.findMany({
          where: {
            deletedAt: null,
            action: { in: GROUP_ACTIONS },
            targetId: groupScope,
          },
          select: auditSelect,
          orderBy: { createdAt: "desc" },
          take: AUDIT_SCAN,
        }),
    groupIds?.length === 0
      ? []
      : db.groupBans.findMany({
          where: { login, groupId: groupScope, group: { deletedAt: null } },
          select: {
            groupId: true,
            reason: true,
            expiresAt: true,
            createdAt: true,
            group: { select: { name: true } },
            bannedBy: { select: { login: true, nickName: true } },
          },
          orderBy: { createdAt: "desc" },
        }),
  ]);

  const names = new Map([
    ...serverName,
    ...groupRows.map((g) => [g.id, g.name] as const),
  ]);

  const toEntry =
    (scope: "server" | "group") =>
    (log: AuditRow): PlayerModerationEntry[] => {
      const target = auditTarget(log.details);
      if (target.login !== login) return [];
      // Entries of deleted servers and groups stay hidden
      if (!names.has(log.targetId)) return [];
      return [
        {
          id: log.id,
          action: log.action,
          scope,
          scopeId: log.targetId,
          scopeName: names.get(log.targetId) ?? log.targetId,
          reason: target.reason ?? null,
          actor: log.user,
          viaApi: log.apiKeyId !== null,
          createdAt: log.createdAt,
        },
      ];
    };

  const entries = [
    ...serverLogs.flatMap(toEntry("server")),
    ...groupLogs.flatMap(toEntry("group")),
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return {
    entries,
    groupBans: bans.map((b) => ({
      groupId: b.groupId,
      groupName: b.group.name,
      reason: b.reason,
      expiresAt: b.expiresAt,
      createdAt: b.createdAt,
      bannedBy: b.bannedBy,
    })),
  };
}

const auditSelect = {
  id: true,
  action: true,
  targetId: true,
  details: true,
  apiKeyId: true,
  createdAt: true,
  user: { select: { login: true, nickName: true } },
} satisfies Prisma.AuditLogsSelect;

type AuditRow = Prisma.AuditLogsGetPayload<{ select: typeof auditSelect }>;

const CHAT_SORTS = new Set(["createdAt"]);

// One page of a player's chat on live servers the viewer moderates; the filter matches message text
export async function getPlayerChatPaginated(
  pagination: PaginationState,
  sorting: { field: string; order: "asc" | "desc" },
  filter: string,
  rawLogin: string = "",
): Promise<ServerResponse<PaginationResponse<PlayerChatEntry>>> {
  return doServerActionWithAuth([], async (session) => {
    const login = parseLogin(rawLogin);
    const db = getClient();
    const visible = accessibleServerIds(session);
    const moderated = moderatedServerIds(session);
    const servers = (
      await db.servers.findMany({
        where: { deletedAt: null, id: inIds(visible) },
        select: { id: true, name: true },
      })
    ).filter((s) => !moderated || moderated.includes(s.id));
    if (servers.length === 0) return { totalCount: 0, data: [] };

    const serverName = new Map(servers.map((s) => [s.id, s.name]));
    const where: Prisma.ChatMessagesWhereInput = {
      login,
      serverId: { in: servers.map((s) => s.id) },
      ...(filter && { message: { contains: filter } }),
    };
    const field = CHAT_SORTS.has(sorting.field) ? sorting.field : "createdAt";

    const [totalCount, rows] = await Promise.all([
      db.chatMessages.count({ where }),
      db.chatMessages.findMany({
        where,
        select: {
          id: true,
          serverId: true,
          nickName: true,
          message: true,
          recipient: true,
          createdAt: true,
        },
        skip: pagination.pageIndex * pagination.pageSize,
        take: pagination.pageSize,
        // id breaks ties between messages from the same millisecond
        orderBy: [{ [field]: sorting.order }, { id: sorting.order }],
      }),
    ]);
    return {
      totalCount,
      data: rows.map((r) => ({
        ...r,
        serverName: serverName.get(r.serverId) ?? r.serverId,
      })),
    };
  });
}

const SEARCH_LIMIT = 50;
const FAKE_PLAYER_PREFIX = "*";
const MIN_QUERY = 2;
const MAX_QUERY = 64;

export interface PlayerSearchResult {
  login: string;
  nickName: string;
  // null for players only known from records, before sessions were tracked
  lastSeen: Date | null;
  lastServer: { id: string; name: string } | null;
  online: boolean;
}

// Players seen on the viewer's servers; an empty query lists the most recently seen
export async function searchPlayers(
  rawQuery: string,
): Promise<ServerResponse<PlayerSearchResult[]>> {
  return doServerActionWithAuth([], (session) =>
    searchFor(session, rawQuery, SEARCH_LIMIT),
  );
}

// The same search for an actor; limit is capped at the panel's own page size
export function searchPlayersAs(
  actor: Actor,
  rawQuery: string,
  limit = SEARCH_LIMIT,
): Promise<PlayerSearchResult[]> {
  return searchFor({ user: actor.claims }, rawQuery, limit);
}

async function searchFor(
  session: Access,
  rawQuery: string,
  limit: number,
): Promise<PlayerSearchResult[]> {
  const max = Math.min(Math.max(1, limit), SEARCH_LIMIT);
  const query = rawQuery.trim().slice(0, MAX_QUERY);
  const db = getClient();
  const visible = accessibleServerIds(session);
  const servers = await db.servers.findMany({
    where: { deletedAt: null, id: inIds(visible) },
    select: { id: true, name: true },
  });
  if (servers.length === 0) return [];
  const serverIds = servers.map((s) => s.id);
  const serverName = new Map(servers.map((s) => [s.id, s.name]));

  if (query.length > 0 && query.length < MIN_QUERY) return [];
  // Dedicated-server fake players (*fakeplayer1*) aren't people worth finding
  const real = { NOT: { login: { startsWith: FAKE_PLAYER_PREFIX } } };
  const match = query
    ? {
        OR: [{ login: { contains: query } }, { nickName: { contains: query } }],
      }
    : {};

  const seen = await db.playerSessions.groupBy({
    by: ["login"],
    where: { serverId: { in: serverIds }, AND: [match, real] },
    _max: { lastSeenAt: true },
    orderBy: { _max: { lastSeenAt: "desc" } },
    take: max,
  });
  const logins = seen.map((s) => s.login);

  // Latest session per login gives the current nickname, server and online state
  const latest = new Map<
    string,
    { nickName: string; serverId: string; lastSeenAt: Date; online: boolean }
  >();
  if (logins.length > 0) {
    const rows = await db.playerSessions.findMany({
      where: { login: { in: logins }, serverId: { in: serverIds } },
      select: {
        login: true,
        nickName: true,
        serverId: true,
        lastSeenAt: true,
        endedAt: true,
      },
      orderBy: { lastSeenAt: "desc" },
      // Enough rows to hold every login's newest session in the usual case
      take: max * 20,
    });
    const now = Date.now();
    for (const row of rows) {
      const online =
        row.endedAt === null &&
        now - row.lastSeenAt.getTime() < ONLINE_GRACE_MS;
      const current = latest.get(row.login);
      if (!current) latest.set(row.login, { ...row, online });
      else if (online) current.online = true;
    }
  }

  const results: PlayerSearchResult[] = seen.map((s) => {
    const row = latest.get(s.login);
    return {
      login: s.login,
      nickName: row?.nickName ?? s.login,
      lastSeen: s._max.lastSeenAt,
      lastServer: row
        ? { id: row.serverId, name: serverName.get(row.serverId) ?? "" }
        : null,
      online: row?.online ?? false,
    };
  });

  // Players from before session tracking, found through their records
  if (query && results.length < max) {
    const users = await db.users.findMany({
      where: {
        AND: [match, real, { login: { notIn: logins } }],
        ...(visible && {
          records: {
            some: { serverId: { in: serverIds }, deletedAt: null },
          },
        }),
      },
      select: { login: true, nickName: true },
      orderBy: { updatedAt: "desc" },
      take: max - results.length,
    });
    for (const user of users) {
      results.push({
        login: user.login,
        nickName: user.nickName,
        lastSeen: null,
        lastServer: null,
        online: false,
      });
    }
  }
  return results;
}

const RECORD_SORTS = new Set(["createdAt", "time", "round", "points"]);

const recordSelect = {
  id: true,
  time: true,
  round: true,
  points: true,
  createdAt: true,
  mapId: true,
  serverId: true,
  matchId: true,
  map: { select: { name: true, uid: true } },
  match: { select: { mode: true } },
} satisfies Prisma.RecordsSelect;

// One page of a player's records on the viewer's servers; the filter matches map names
export async function getPlayerRecordsPaginated(
  pagination: PaginationState,
  sorting: { field: string; order: "asc" | "desc" },
  filter: string,
  rawLogin: string = "",
): Promise<ServerResponse<PaginationResponse<PlayerProfileRecord>>> {
  return doServerActionWithAuth([], async (session) => {
    const login = parseLogin(rawLogin);
    const db = getClient();
    const visible = accessibleServerIds(session);
    const servers = await db.servers.findMany({
      where: { deletedAt: null, id: inIds(visible) },
      select: { id: true, name: true },
    });
    const serverName = new Map(servers.map((s) => [s.id, s.name]));
    const where: Prisma.RecordsWhereInput = {
      login,
      deletedAt: null,
      serverId: { in: servers.map((s) => s.id) },
      ...(filter && { map: { name: { contains: filter } } }),
    };
    const field = RECORD_SORTS.has(sorting.field) ? sorting.field : "createdAt";

    const [totalCount, rows] = await Promise.all([
      db.records.count({ where }),
      db.records.findMany({
        where,
        select: recordSelect,
        skip: pagination.pageIndex * pagination.pageSize,
        take: pagination.pageSize,
        // id keeps pages stable when sort values tie
        orderBy: [{ [field]: sorting.order }, { id: sorting.order }],
      }),
    ]);
    return {
      totalCount,
      data: rows.map((r) => ({
        id: r.id,
        time: r.time,
        round: r.round,
        points: r.points,
        createdAt: r.createdAt,
        mapId: r.mapId,
        mapName: r.map.name,
        mapUid: r.map.uid,
        serverId: r.serverId,
        serverName: r.serverId ? (serverName.get(r.serverId) ?? null) : null,
        matchId: r.matchId,
        mode: r.match?.mode ?? null,
      })),
    };
  });
}

// Latest recorded matches of a player on the servers the actor reaches, newest first
export async function getPlayerRecentMatchesAs(
  actor: Actor,
  rawLogin: string,
  limit = 10,
) {
  const login = parseLogin(rawLogin);
  const visible = accessibleServerIds({ user: actor.claims });
  const servers = await getClient().servers.findMany({
    where: { deletedAt: null, id: inIds(visible) },
    select: { id: true },
  });
  if (servers.length === 0) return [];
  return getClient().matches.findMany({
    where: {
      deletedAt: null,
      serverId: { in: servers.map((s) => s.id) },
      records: { some: { login, deletedAt: null, time: { not: -1 } } },
    },
    select: {
      id: true,
      serverId: true,
      mode: true,
      createdAt: true,
      map: { select: { uid: true, name: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: limit,
  });
}
