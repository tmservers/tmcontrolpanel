import { doServerActionWithAuth } from "@/lib/actions";
import { getClient } from "@/lib/dbclient";
import { gbxService, getGbxClient } from "@/lib/gbx-service";
import { getLogger } from "@/lib/logger";
import {
  buildLeaderboard,
  modeLabel,
  topRecords,
  toPublicPlayers,
} from "@/lib/public-status";
import { assertResourceId } from "@/lib/resource-id";
import { ServerError, ServerResponse } from "@/types/responses";
import {
  DEFAULT_STATUS_PAGE_SETTINGS,
  gameModeLabel,
  STATUS_PAGE_SLUG,
  type PublicStatus,
  type PublicStatusMap,
  type SMapInfo,
  type StatusPageSettings,
} from "@tmcontrolpanel/shared";
import "server-only";

export const statusPagePermissions = (serverId: string) => [
  `servers:${serverId}:admin`,
  `group:servers:${serverId}:admin`,
];

const CACHE_TTL_MS = 10_000;
const CACHE_MAX = 500;
const MATCHES_LIMIT = 5;

// Per-process cache so a busy or abused public page costs one GBX round trip per TTL
const cache = new Map<
  string,
  { at: number; value: Promise<PublicStatus | null> }
>();

export function clearPublicStatusCache(slug?: string) {
  if (slug) cache.delete(slug);
  else cache.clear();
}

// Public snapshot of a server by status page slug; null when the page doesn't exist or is off
export function getPublicStatus(slug: string): Promise<PublicStatus | null> {
  if (!STATUS_PAGE_SLUG.test(slug)) return Promise.resolve(null);

  const now = Date.now();
  const hit = cache.get(slug);
  if (hit && now - hit.at < CACHE_TTL_MS) return hit.value;

  if (cache.size >= CACHE_MAX) {
    for (const [key, entry] of cache) {
      if (now - entry.at >= CACHE_TTL_MS) cache.delete(key);
    }
    if (cache.size >= CACHE_MAX) cache.clear();
  }

  const value = loadPublicStatus(slug);
  cache.set(slug, { at: now, value });
  // Failures shouldn't stick for the whole TTL
  value.catch(() => cache.delete(slug));
  return value;
}

async function loadPublicStatus(slug: string): Promise<PublicStatus | null> {
  const db = getClient();
  const page = await db.serverStatusPages.findFirst({
    where: { slug, enabled: true, server: { deletedAt: null } },
    select: {
      serverId: true,
      showPlayers: true,
      showLeaderboard: true,
      showMatches: true,
      showRecords: true,
      server: { select: { name: true } },
    },
  });
  if (!page) return null;
  const { serverId } = page;
  const log = getLogger(serverId);

  const online = await gbxService
    .serverStatus(serverId)
    .then((status) => status.isConnected)
    .catch(() => false);

  let map: PublicStatusMap | null = null;
  let mapUid: string | null = null;
  let mode: string | null = null;
  let maxPlayers: number | null = null;
  let snapshot: Awaited<ReturnType<typeof gbxService.liveSnapshot>> | null =
    null;

  if (online) {
    try {
      const [live, [mapInfo, options]] = await Promise.all([
        gbxService.liveSnapshot(serverId),
        getGbxClient(serverId).multicall<
          [SMapInfo, { CurrentMaxPlayers?: number }]
        >([["GetCurrentMapInfo"], ["GetServerOptions"]]),
      ]);
      snapshot = live;
      // Only the player limit leaves this block: the options also hold passwords
      maxPlayers = options?.CurrentMaxPlayers ?? null;
      if (mapInfo?.UId) {
        mapUid = mapInfo.UId;
        const stored = await db.maps.findFirst({
          where: { uid: mapInfo.UId, deletedAt: null },
          select: { thumbnailUrl: true, authorNickname: true },
        });
        map = {
          name: mapInfo.Name,
          // The server often leaves AuthorNickname empty; never fall back to the account login
          author: mapInfo.AuthorNickname || stored?.authorNickname || "",
          thumbnailUrl: stored?.thumbnailUrl ?? null,
          authorTime: mapInfo.AuthorTime > 0 ? mapInfo.AuthorTime : null,
        };
      }
      const type = live.liveInfo.type;
      mode = type ? gameModeLabel(type) : live.liveInfo.mode || null;
    } catch (error) {
      log.warn({ err: error }, "Failed to read live state for status page");
    }
  }

  const players = snapshot?.activePlayers ?? [];

  const [matches, records] = await Promise.all([
    page.showMatches
      ? db.matches.findMany({
          where: {
            serverId,
            deletedAt: null,
            records: { some: { deletedAt: null, time: { not: -1 } } },
          },
          select: {
            mode: true,
            createdAt: true,
            map: { select: { name: true } },
          },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          take: MATCHES_LIMIT,
        })
      : null,
    page.showRecords && mapUid
      ? db.records.findMany({
          where: { serverId, mapUid, time: { gt: 0 }, deletedAt: null },
          select: {
            login: true,
            time: true,
            createdAt: true,
            user: { select: { nickName: true } },
          },
          orderBy: [{ time: "asc" }, { createdAt: "asc" }],
          take: 200,
        })
      : null,
  ]);

  return {
    name: page.server.name,
    online,
    map,
    mode,
    playerCount: players.length,
    maxPlayers,
    players: page.showPlayers ? toPublicPlayers(players) : null,
    leaderboard:
      page.showLeaderboard && snapshot
        ? buildLeaderboard(snapshot.liveInfo)
        : null,
    matches:
      matches?.map((match) => ({
        mode: modeLabel(match.mode),
        mapName: match.map.name,
        playedAt: match.createdAt.toISOString(),
      })) ?? null,
    // Records belong to the current map, so there is nothing to show without one
    records:
      page.showRecords && mapUid
        ? topRecords(
            (records ?? []).map((row) => ({
              login: row.login,
              time: row.time,
              createdAt: row.createdAt,
              nickName: row.user?.nickName ?? null,
            })),
          )
        : null,
    updatedAt: new Date().toISOString(),
  };
}

export interface ServerStatusPage {
  settings: StatusPageSettings;
  // Null until the page is saved for the first time
  slug: string | null;
}

export async function getServerStatusPage(
  serverId: string,
): Promise<ServerResponse<ServerStatusPage>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(statusPagePermissions(serverId), async () => {
    const db = getClient();
    const server = await db.servers.findFirst({
      where: { id: serverId, deletedAt: null },
      select: { statusPage: true },
    });
    if (!server) throw new ServerError("Server not found", "NotFound");
    const row = server.statusPage;
    if (!row) return { settings: DEFAULT_STATUS_PAGE_SETTINGS, slug: null };
    return {
      settings: {
        enabled: row.enabled,
        showPlayers: row.showPlayers,
        showLeaderboard: row.showLeaderboard,
        showMatches: row.showMatches,
        showRecords: row.showRecords,
      },
      slug: row.slug,
    };
  });
}
