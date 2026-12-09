"use server";
import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession } from "@/lib/actor";
import { parseInput } from "@/lib/admin-inputs";
import {
  ACTIVE_MATCH_EVENT_STATUSES,
  loginWindowsOverlap,
  matchEventSchema,
  matchLoginSchema,
  matchSetupSchema,
  MAX_EVENT_HOURS,
  type EventTimes,
  type MatchEventInput,
  type MatchLoginInput,
  type MatchSetupInput,
} from "@/lib/cloud/match-events";
import { getCloudProvider } from "@/lib/cloud/registry";
import { getClient } from "@/lib/dbclient";
import { getRedisClient } from "@/lib/redis";
import { assertResourceId } from "@/lib/resource-id";
import {
  encryptServerPassword,
  requireServerCredentialsKey,
} from "@/lib/server-credentials";
import { ServerError, type ServerResponse } from "@/types/responses";
import { logAudit } from "../database/server-only/audit-logs";
import { captureMatchSetup } from "./server-only/match-setups";
import { authorizePanelTarget } from "./server-only/panel-target";

const managePermissions = (projectId: string) => [
  "hetzner:servers:create",
  `hetzner:${projectId}:admin`,
];

const MAX_EVENT_MS = MAX_EVENT_HOURS * 60 * 60_000;
const active = { in: [...ACTIVE_MATCH_EVENT_STATUSES] };

async function assertProvisioningProject(projectId: string) {
  const provider = await getCloudProvider(projectId);
  if (!provider.capabilities.create) {
    throw new ServerError(
      "Match events need a provider that can create machines",
      "CloudCapabilityUnsupported",
    );
  }
  return provider;
}

export async function addMatchLogin(
  projectId: string,
  data: MatchLoginInput,
): Promise<ServerResponse> {
  assertResourceId(projectId);
  return doServerActionWithAuth(
    managePermissions(projectId),
    async (session) => {
      requireServerCredentialsKey();
      const input = parseInput(matchLoginSchema, data);
      await assertProvisioningProject(projectId);
      const password = encryptServerPassword(input.password);
      // Adding a known login again replaces its password
      const login = await getClient().matchServerLogins.upsert({
        where: { projectId_login: { projectId, login: input.login } },
        create: { projectId, login: input.login, password },
        update: { password },
        select: { id: true },
      });
      await logAudit(session.user.id, projectId, "cloud.match-login.save", {
        id: login.id,
        login: input.login,
      });
    },
  );
}

export async function deleteMatchLogin(
  projectId: string,
  loginId: string,
): Promise<ServerResponse> {
  assertResourceId(projectId);
  assertResourceId(loginId);
  return doServerActionWithAuth(
    managePermissions(projectId),
    async (session) => {
      const { count } = await getClient().matchServerLogins.deleteMany({
        where: { id: loginId, projectId, events: { none: { status: active } } },
      });
      if (count === 0) {
        throw new ServerError(
          "This login is used by a planned or running match event",
          "MatchLoginInUse",
        );
      }
      await logAudit(session.user.id, projectId, "cloud.match-login.delete", {
        id: loginId,
      });
    },
  );
}

// Copies a server's configuration, maps and scripts into the panel; the server must be online
export async function createMatchSetup(
  projectId: string,
  data: MatchSetupInput,
): Promise<ServerResponse<{ id: string; files: number; bytes: number }>> {
  assertResourceId(projectId);
  return doServerActionWithAuth(
    managePermissions(projectId),
    async (session) => {
      const input = parseInput(matchSetupSchema, data);
      await assertProvisioningProject(projectId);
      const server = await getClient().servers.findFirst({
        where: { id: input.serverId, deletedAt: null },
        select: { id: true, name: true },
      });
      if (!server) {
        throw new ServerError("Server not found", "ServerNotFound");
      }
      // Checks that the user administers the server before reading anything from it
      const setup = await captureMatchSetup(
        actorFromSession(session),
        projectId,
        input.name,
        server,
      );
      await logAudit(session.user.id, projectId, "cloud.match-setup.create", {
        ...setup,
        name: input.name,
        serverId: server.id,
      });
      return setup;
    },
  );
}

export async function deleteMatchSetup(
  projectId: string,
  setupId: string,
): Promise<ServerResponse> {
  assertResourceId(projectId);
  assertResourceId(setupId);
  return doServerActionWithAuth(
    managePermissions(projectId),
    async (session) => {
      const { count } = await getClient().matchSetups.deleteMany({
        where: { id: setupId, projectId, events: { none: { status: active } } },
      });
      if (count === 0) {
        throw new ServerError(
          "This setup is used by a planned or running match event",
          "MatchSetupInUse",
        );
      }
      await logAudit(session.user.id, projectId, "cloud.match-setup.delete", {
        id: setupId,
      });
    },
  );
}

// Picking a login and saving the event must not interleave, or two events get the same login
async function withLoginLock<T>(run: () => Promise<T>): Promise<T> {
  const redis = await getRedisClient();
  const key = "match-events:plan";
  if ((await redis.set(key, "1", "EX", 15, "NX")) !== "OK") {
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
async function busyLogins(
  times: EventTimes,
  exceptEventId?: string,
): Promise<Set<string>> {
  const events = await getClient().matchEvents.findMany({
    where: {
      status: active,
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

export async function createMatchEvent(
  projectId: string,
  data: MatchEventInput,
): Promise<ServerResponse<{ id: string }>> {
  assertResourceId(projectId);
  return doServerActionWithAuth(
    managePermissions(projectId),
    async (session) => {
      requireServerCredentialsKey();
      const input = parseInput(matchEventSchema, data);
      const times = {
        startsAt: new Date(input.startsAt),
        endsAt: new Date(input.endsAt),
        leadMinutes: input.leadMinutes,
        idleMinutes: input.idleMinutes,
        maxOvertimeMinutes: input.maxOvertimeMinutes,
      };
      if (times.endsAt.getTime() <= Date.now()) {
        throw new ServerError("The end is in the past", "ValidationError");
      }
      await authorizePanelTarget(session, {
        createServer: true,
        groupId: input.groupId,
      });
      const db = getClient();
      const setup = await db.matchSetups.findFirst({
        where: { id: input.setupId, projectId },
        select: { id: true },
      });
      if (!setup) throw new ServerError("Match setup not found", "NotFound");

      const provider = await assertProvisioningProject(projectId);
      const type = (await provider.listServerTypes()).find(
        (t) => t.id === input.serverType,
      );
      if (
        !type ||
        // The dedicated server doesn't run on ARM
        type.architecture !== "x86" ||
        !type.prices.some((price) => price.location === input.location)
      ) {
        throw new ServerError(
          "This plan is not available at this location",
          "CloudServerTypeUnavailable",
        );
      }

      const event = await withLoginLock(async () => {
        const busy = await busyLogins(times);
        const logins = await db.matchServerLogins.findMany({
          where: { projectId },
          orderBy: { createdAt: "asc" },
        });
        const login = logins.find((l) => !busy.has(l.login));
        if (!login) {
          throw new ServerError(
            logins.length === 0
              ? "Add a dedicated server login first"
              : "All dedicated server logins are in use around that time. Add another login or pick another time.",
            "MatchLoginsBusy",
          );
        }
        return db.matchEvents.create({
          data: {
            projectId,
            name: input.name,
            setupId: setup.id,
            loginId: login.id,
            groupId: input.groupId,
            serverType: input.serverType,
            location: input.location,
            joinPassword: input.joinPassword
              ? encryptServerPassword(input.joinPassword)
              : null,
            includePlugins: input.includePlugins,
            ...times,
            createdById: session.user.id,
          },
          select: { id: true },
        });
      });
      await logAudit(session.user.id, projectId, "cloud.match-event.plan", {
        ...input,
        id: event.id,
        joinPassword: input.joinPassword ? "*****" : undefined,
      });
      return event;
    },
  );
}

// Moves the end of a planned or running event
export async function changeMatchEventEnd(
  projectId: string,
  eventId: string,
  endsAt: string,
): Promise<ServerResponse> {
  assertResourceId(projectId);
  assertResourceId(eventId);
  return doServerActionWithAuth(
    managePermissions(projectId),
    async (session) => {
      const db = getClient();
      const event = await db.matchEvents.findFirst({
        where: { id: eventId, projectId },
        include: { login: { select: { login: true } } },
      });
      if (!event) throw new ServerError("Match event not found", "NotFound");
      const { endsAt: parsed } = parseInput(
        matchEventSchema.innerType().pick({ endsAt: true }),
        { endsAt },
      );
      const end = new Date(parsed);
      // The same limits as when planning
      if (
        end.getTime() <= Math.max(Date.now(), event.startsAt.getTime()) ||
        end.getTime() - event.startsAt.getTime() > MAX_EVENT_MS
      ) {
        throw new ServerError(
          "The end must be in the future, after the start and within 7 days of it",
          "ValidationError",
        );
      }
      await withLoginLock(async () => {
        const busy = await busyLogins({ ...event, endsAt: end }, event.id);
        if (event.login && busy.has(event.login.login)) {
          throw new ServerError(
            "Another match event needs this event's login by then",
            "MatchLoginsBusy",
          );
        }
        const { count } = await db.matchEvents.updateMany({
          where: {
            id: event.id,
            status: { in: ["scheduled", "creating", "configuring", "ready"] },
          },
          data: { endsAt: end },
        });
        if (count === 0) {
          throw new ServerError("This event is already over", "MatchEventOver");
        }
      });
      await logAudit(session.user.id, projectId, "cloud.match-event.end", {
        id: event.id,
        endsAt: end.toISOString(),
      });
    },
  );
}

// Cancels a planned event, or has the scheduler delete a running event's machine within a minute
export async function endMatchEvent(
  projectId: string,
  eventId: string,
): Promise<ServerResponse<{ cancelled: boolean }>> {
  assertResourceId(projectId);
  assertResourceId(eventId);
  return doServerActionWithAuth(
    managePermissions(projectId),
    async (session) => {
      const db = getClient();
      const where = { id: eventId, projectId };
      // The scheduler claims with the same compare-and-set, so exactly one of them wins
      const cancelled = await db.matchEvents.updateMany({
        where: { ...where, status: "scheduled" },
        data: {
          status: "cancelled",
          finishedAt: new Date(),
          joinPassword: null,
        },
      });
      if (cancelled.count === 0) {
        const ended = await db.matchEvents.updateMany({
          where: { ...where, status: active },
          data: { endRequested: true },
        });
        if (ended.count === 0) {
          throw new ServerError("This event is already over", "MatchEventOver");
        }
      }
      await logAudit(session.user.id, projectId, "cloud.match-event.cancel", {
        id: eventId,
      });
      return { cancelled: cancelled.count > 0 };
    },
  );
}
