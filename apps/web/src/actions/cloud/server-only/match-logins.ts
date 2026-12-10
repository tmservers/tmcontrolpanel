import { checkDedicatedLogin } from "@/lib/api/nadeo";
import {
  ACTIVE_MATCH_EVENT_STATUSES,
  loginWindowsOverlap,
  type EventTimes,
} from "@/lib/cloud/match-events";
import { getClient } from "@/lib/dbclient";
import { getRedisClient } from "@/lib/redis";
import { decryptServerPassword } from "@/lib/server-credentials";
import { ServerError } from "@/types/responses";
import type { MatchServerLogins } from "@tmcontrolpanel/db";
import "server-only";

const LOCK_SECONDS = 60;

// Picking a login and saving the event must not interleave, or two events get the same login
export async function withLoginLock<T>(run: () => Promise<T>): Promise<T> {
  const redis = await getRedisClient();
  const key = "match-events:plan";
  if ((await redis.set(key, "1", "EX", LOCK_SECONDS, "NX")) !== "OK") {
    throw new ServerError(
      "Another match event is being saved. Try again in a moment.",
      "MatchEventBusy",
    );
  }
  try {
    return await run();
  } finally {
    await redis.del(key).catch(() => undefined);
  }
}

// The same login may be stored in several projects, so conflicts are found by login name
export async function busyLogins(
  times: EventTimes,
  exceptEventId?: string,
): Promise<Set<string>> {
  const events = await getClient().matchEvents.findMany({
    where: {
      status: { in: [...ACTIVE_MATCH_EVENT_STATUSES] },
      ...(exceptEventId && { id: { not: exceptEventId } }),
    },
    select: {
      startsAt: true,
      endsAt: true,
      leadMinutes: true,
      idleMinutes: true,
      maxOvertimeMinutes: true,
      login: { select: { login: true } },
    },
  });
  return new Set(
    events
      .filter((event) => event.login && loginWindowsOverlap(event, times))
      .map((event) => event.login!.login),
  );
}

export const loginRejected = async (
  login: MatchServerLogins,
): Promise<boolean> =>
  (await checkDedicatedLogin(
    login.login,
    decryptServerPassword(login.password),
  )) === "rejected";

// The first login that is free at that time and that Nadeo accepts. Call it inside withLoginLock.
export async function findFreeLogin(
  projectId: string,
  times: EventTimes,
  options: {
    exceptEventId?: string;
    skip?: string;
    // Tried first
    preferId?: string | null;
  } = {},
): Promise<{ login: MatchServerLogins | null; rejected: string[] }> {
  const busy = await busyLogins(times, options.exceptEventId);
  const logins = await getClient().matchServerLogins.findMany({
    where: { projectId },
    orderBy: { createdAt: "asc" },
  });
  logins.sort(
    (a, b) =>
      Number(b.id === options.preferId) - Number(a.id === options.preferId),
  );
  const rejected: string[] = [];
  for (const login of logins) {
    if (busy.has(login.login) || login.login === options.skip) continue;
    if (!(await loginRejected(login))) return { login, rejected };
    rejected.push(login.login);
  }
  return { login: null, rejected };
}
