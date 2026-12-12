import { doServerActionWithAuth } from "@/lib/actions";
import { type Actor, requirePermission } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { ServerResponse } from "@/types/responses";
import { Records } from "@tmcontrolpanel/db";
import { serverPermissions } from "@tmcontrolpanel/shared";
import "server-only";

export async function exportRecords(
  serverId: string,
  mapUid?: string,
): Promise<ServerResponse<Records[]>> {
  return doServerActionWithAuth(
    [
      `servers:${serverId}:member`,
      `servers:${serverId}:moderator`,
      `servers:${serverId}:admin`,
      `group:servers:${serverId}:member`,
      `group:servers:${serverId}:moderator`,
      `group:servers:${serverId}:admin`,
    ],
    async () => {
      const db = getClient();

      const records = await db.records.findMany({
        where: {
          serverId,
          mapUid,
          deletedAt: null,
        },
        orderBy: {
          createdAt: "desc",
        },
      });

      return records;
    },
  );
}

export interface RankedTime {
  login: string;
  time: number;
}

// Each player's best finished time on a map of the server, fastest first; DNFs and deleted records stay out
async function bestTimes(serverId: string, mapUid: string) {
  const rows = await getClient().records.groupBy({
    by: ["login"],
    where: {
      serverId,
      mapUid,
      deletedAt: null,
      time: { gt: 0 },
      login: { not: null },
    },
    _min: { time: true },
    orderBy: [{ _min: { time: "asc" } }, { login: "asc" }],
  });
  const times: RankedTime[] = [];
  for (const row of rows) {
    if (row.login !== null && row._min.time !== null) {
      times.push({ login: row.login, time: row._min.time });
    }
  }
  return times;
}

// Tied times share a rank
const rankOf = (times: RankedTime[], index: number) =>
  times.findIndex((t) => t.time === times[index].time) + 1;

// When each login first set the given time on the map
async function achievedAt(
  serverId: string,
  mapUid: string,
  best: RankedTime[],
) {
  if (best.length === 0) return new Map<string, Date>();
  const rows = await getClient().records.findMany({
    where: {
      serverId,
      mapUid,
      deletedAt: null,
      OR: best.map((b) => ({ login: b.login, time: b.time })),
    },
    select: { login: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  const first = new Map<string, Date>();
  for (const row of rows) {
    if (row.login && !first.has(row.login)) first.set(row.login, row.createdAt);
  }
  return first;
}

// One page of a map's leaderboard on a server; page is 1-based
export async function getMapLeaderboardAs(
  actor: Actor,
  serverId: string,
  mapUid: string,
  page: number,
  pageSize: number,
) {
  requirePermission(actor, serverPermissions.member, serverId);

  const all = await bestTimes(serverId, mapUid);
  const start = (page - 1) * pageSize;
  const slice = all.slice(start, start + pageSize);
  const [times, users] = await Promise.all([
    achievedAt(serverId, mapUid, slice),
    getClient().users.findMany({
      where: { login: { in: slice.map((t) => t.login) } },
      select: { login: true, nickName: true },
    }),
  ]);
  const nick = new Map(users.map((u) => [u.login, u.nickName]));
  return {
    total: all.length,
    entries: slice.map((t, i) => ({
      rank: rankOf(all, start + i),
      nickName: nick.get(t.login) ?? null,
      time: t.time,
      achievedAt: times.get(t.login) ?? new Date(0),
    })),
  };
}

// A player's best time on a map with its rank; null when the player has none
export async function getPlayerMapRecordAs(
  actor: Actor,
  serverId: string,
  mapUid: string,
  login: string,
) {
  requirePermission(actor, serverPermissions.member, serverId);

  const all = await bestTimes(serverId, mapUid);
  const index = all.findIndex((t) => t.login === login);
  if (index === -1) return null;
  const times = await achievedAt(serverId, mapUid, [all[index]]);
  return {
    mapUid,
    rank: rankOf(all, index),
    rankedPlayers: all.length,
    time: all[index].time,
    achievedAt: times.get(login) ?? new Date(0),
  };
}
