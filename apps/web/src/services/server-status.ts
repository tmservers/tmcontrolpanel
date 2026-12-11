import { type Actor, actorHasPermission, requirePermission } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { gbxService, getGbxClient } from "@/lib/gbx-service";
import { getLogger } from "@/lib/logger";
import { isSpectator } from "@/lib/public-status";
import { stripTmTags } from "@/lib/tmtags";
import { createTtlCache } from "@/lib/ttl-cache";
import { joinLinkFor } from "@/services/gbx/advanced";
import { ServerError } from "@/types/responses";
import {
  gameModeLabel,
  type LiveSnapshot,
  type PublicStatusMap,
  serverPermissions,
  type SMapInfo,
  type SPlayerInfo,
} from "@tmcontrolpanel/shared";
import type { ApiServerStatus } from "@tmcontrolpanel/shared/public-api";
import "server-only";

// Same freshness as the public status page
export const SERVER_STATUS_TTL_MS = 10_000;

export interface ServerLive {
  panelName: string;
  online: boolean;
  connectedAt: number | null;
  // The dedicated server's own name, with formatting; null while offline
  serverName: string | null;
  map: PublicStatusMap | null;
  mapUid: string | null;
  mode: string | null;
  maxPlayers: number | null;
  maxSpectators: number | null;
  snapshot: LiveSnapshot | null;
  // Carries the password: only for callers who may see it
  joinLink: string | null;
  checkedAt: number;
}

interface ServerOptions {
  Name?: string;
  Password?: string;
  CurrentMaxPlayers?: number;
  CurrentMaxSpectators?: number;
}

// One read of a server's live state; an offline server costs no dedicated-server call
export async function loadServerLive(
  serverId: string,
): Promise<ServerLive | null> {
  const db = getClient();
  const server = await db.servers.findFirst({
    where: { id: serverId, deletedAt: null },
    select: { name: true },
  });
  if (!server) return null;

  const status = await gbxService.serverStatus(serverId).catch(() => null);
  const live: ServerLive = {
    panelName: server.name,
    online: status?.isConnected ?? false,
    connectedAt: status?.isConnected ? (status.connectedAt ?? null) : null,
    serverName: null,
    map: null,
    mapUid: null,
    mode: null,
    maxPlayers: null,
    maxSpectators: null,
    snapshot: null,
    joinLink: null,
    checkedAt: Date.now(),
  };
  if (!live.online) return live;

  try {
    const [snapshot, [mapInfo, options, mainPlayer]] = await Promise.all([
      gbxService.liveSnapshot(serverId),
      getGbxClient(serverId).multicall<[SMapInfo, ServerOptions, SPlayerInfo]>([
        ["GetCurrentMapInfo"],
        ["GetServerOptions"],
        ["GetMainServerPlayerInfo"],
      ]),
    ]);
    live.snapshot = snapshot;
    // Only these fields leave this block: the options also hold passwords
    live.serverName = options?.Name || null;
    live.maxPlayers = options?.CurrentMaxPlayers ?? null;
    live.maxSpectators = options?.CurrentMaxSpectators ?? null;
    live.joinLink = mainPlayer?.Login
      ? joinLinkFor(mainPlayer.Login, options?.Password)
      : null;
    if (mapInfo?.UId) {
      live.mapUid = mapInfo.UId;
      const stored = await db.maps.findFirst({
        where: { uid: mapInfo.UId, deletedAt: null },
        select: { thumbnailUrl: true, authorNickname: true },
      });
      live.map = {
        name: mapInfo.Name,
        // The server often leaves AuthorNickname empty; never fall back to the account login
        author: mapInfo.AuthorNickname || stored?.authorNickname || "",
        thumbnailUrl: stored?.thumbnailUrl ?? null,
        authorTime: mapInfo.AuthorTime > 0 ? mapInfo.AuthorTime : null,
      };
    }
    const type = snapshot.liveInfo.type;
    live.mode = type ? gameModeLabel(type) : snapshot.liveInfo.mode || null;
  } catch (error) {
    getLogger(serverId).warn(
      { err: error },
      "Failed to read live state for server status",
    );
  }
  return live;
}

const cache = createTtlCache<ServerLive | null>(SERVER_STATUS_TTL_MS, 500);

export function clearServerStatusCache() {
  cache.clear();
}

export function toApiServerStatus(
  serverId: string,
  live: ServerLive,
  withJoinLink: boolean,
): ApiServerStatus {
  const players = live.snapshot?.activePlayers ?? [];
  const spectators = players.filter(isSpectator).length;
  const name = live.serverName ?? live.panelName;
  return {
    id: serverId,
    online: live.online,
    connectedAt:
      live.connectedAt === null
        ? null
        : new Date(live.connectedAt).toISOString(),
    name,
    plainName: stripTmTags(name),
    playerCount: players.length - spectators,
    spectatorCount: spectators,
    maxPlayers: live.maxPlayers,
    maxSpectators: live.maxSpectators,
    map:
      live.map && live.mapUid
        ? {
            uid: live.mapUid,
            name: live.map.name,
            plainName: stripTmTags(live.map.name),
            author: live.map.author,
            authorTime: live.map.authorTime,
            thumbnailUrl: live.map.thumbnailUrl,
          }
        : null,
    mode: live.mode,
    joinLink: withJoinLink ? live.joinLink : null,
    updatedAt: new Date(live.checkedAt).toISOString(),
  };
}

// Cached status for API callers; the join link only for those allowed to read it
export async function getServerStatusAs(
  actor: Actor,
  serverId: string,
  { joinLink }: { joinLink: boolean },
): Promise<ApiServerStatus> {
  requirePermission(actor, serverPermissions.member, serverId);
  const live = await cache.get(serverId, () => loadServerLive(serverId));
  if (!live) throw new ServerError("Server not found", "NotFound");
  // Same rule as getJoinLinkAs
  const withJoinLink =
    joinLink && actorHasPermission(actor, serverPermissions.admin, serverId);
  return toApiServerStatus(serverId, live, withJoinLink);
}
