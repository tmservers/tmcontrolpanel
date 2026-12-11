import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession, requirePermission, type Actor } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import {
  buildLeaderboard,
  modeLabel,
  topRecords,
  toPublicPlayers,
} from "@/lib/public-status";
import { assertResourceId } from "@/lib/resource-id";
import { createTtlCache } from "@/lib/ttl-cache";
import { loadServerLive, SERVER_STATUS_TTL_MS } from "@/services/server-status";
import { ServerError, ServerResponse } from "@/types/responses";
import {
  DEFAULT_STATUS_PAGE_SETTINGS,
  STATUS_PAGE_SLUG,
  type PublicStatus,
  type StatusPageSettings,
} from "@tmcontrolpanel/shared";
import "server-only";

export const statusPagePermissions = (serverId: string) => [
  `servers:${serverId}:admin`,
  `group:servers:${serverId}:admin`,
];

const CACHE_MAX = 500;
const MATCHES_LIMIT = 5;

// Per-process cache so a busy or abused public page costs one GBX round trip per TTL
const cache = createTtlCache<PublicStatus | null>(
  SERVER_STATUS_TTL_MS,
  CACHE_MAX,
);

export function clearPublicStatusCache(slug?: string) {
  if (slug) cache.delete(slug);
  else cache.clear();
}

// Public snapshot of a server by status page slug; null when the page doesn't exist or is off
export function getPublicStatus(slug: string): Promise<PublicStatus | null> {
  if (!STATUS_PAGE_SLUG.test(slug)) return Promise.resolve(null);
  return cache.get(slug, () => loadPublicStatus(slug));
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

  const live = await loadServerLive(serverId);
  const online = live?.online ?? false;
  const map = live?.map ?? null;
  const mapUid = live?.mapUid ?? null;
  const snapshot = live?.snapshot ?? null;
  const maxPlayers = live?.maxPlayers ?? null;
  const mode = live?.mode ?? null;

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
  return doServerActionWithAuth(statusPagePermissions(serverId), (session) =>
    getServerStatusPageAs(actorFromSession(session), serverId),
  );
}

export async function getServerStatusPageAs(
  actor: Actor,
  serverId: string,
): Promise<ServerStatusPage> {
  requirePermission(actor, statusPagePermissions(serverId));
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
}
