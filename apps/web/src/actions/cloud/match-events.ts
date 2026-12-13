"use server";
import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession } from "@/lib/actor";
import { parseInput } from "@/lib/admin-inputs";
import { checkDedicatedLogin } from "@/lib/api/nadeo";
import {
  ACTIVE_MATCH_EVENT_STATUSES,
  CHECK_AHEAD_MINUTES,
  machineWindow,
  matchEventFields,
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
import { assertResourceId } from "@/lib/resource-id";
import {
  encryptServerPassword,
  requireServerCredentialsKey,
} from "@/lib/server-credentials";
import { ServerError, type ServerResponse } from "@/types/responses";
import { logAudit } from "../database/server-only/audit-logs";
import {
  busyLogins,
  findFreeLogin,
  withLoginLock,
} from "./server-only/match-logins";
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
      // Found now, not when the match should start
      if (
        (await checkDedicatedLogin(input.login, input.password)) === "rejected"
      ) {
        throw new ServerError(
          "Nadeo rejects this login or password",
          "MatchLoginRejected",
        );
      }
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

const eventTimes = (input: MatchEventInput): EventTimes => {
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
  return times;
};

async function assertSetupAndPlan(projectId: string, input: MatchEventInput) {
  const setup = await getClient().matchSetups.findFirst({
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
}

// Call it inside withLoginLock
async function requireFreeLogin(
  projectId: string,
  times: EventTimes,
  options?: Parameters<typeof findFreeLogin>[2],
) {
  const { login, rejected } = await findFreeLogin(projectId, times, options);
  if (!login) {
    throw new ServerError(
      rejected.length > 0
        ? `No login is free around that time, and Nadeo rejects ${rejected.join(", ")}. Add it again with the right password.`
        : "All dedicated server logins are in use around that time. Add another login or pick another time.",
      "MatchLoginsBusy",
    );
  }
  return login;
}

// Everything was checked just now; a later event is checked again before its start
const checkedAtSave = (times: EventTimes): Date | null =>
  machineWindow(times).from.getTime() - Date.now() <=
  CHECK_AHEAD_MINUTES * 60_000
    ? new Date()
    : null;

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
      const times = eventTimes(input);
      await authorizePanelTarget(session, {
        createServer: true,
        groupId: input.groupId,
      });
      await assertSetupAndPlan(projectId, input);

      const event = await withLoginLock(async () => {
        const login = await requireFreeLogin(projectId, times);
        return getClient().matchEvents.create({
          data: {
            projectId,
            name: input.name,
            setupId: input.setupId,
            loginId: login.id,
            groupId: input.groupId,
            serverType: input.serverType,
            location: input.location,
            joinPassword: input.joinPassword
              ? encryptServerPassword(input.joinPassword)
              : null,
            includePlugins: input.includePlugins,
            allowFallback: input.allowFallback,
            checkedAt: checkedAtSave(times),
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

// Changes an event whose machine isn't being created yet. Without a join password the current
// one stays; an empty one removes it.
export async function updateMatchEvent(
  projectId: string,
  eventId: string,
  data: MatchEventInput,
): Promise<ServerResponse> {
  assertResourceId(projectId);
  assertResourceId(eventId);
  return doServerActionWithAuth(
    managePermissions(projectId),
    async (session) => {
      requireServerCredentialsKey();
      const input = parseInput(matchEventSchema, data);
      const times = eventTimes(input);
      const db = getClient();
      const event = await db.matchEvents.findFirst({
        where: { id: eventId, projectId },
        select: { status: true, groupId: true, loginId: true },
      });
      if (!event) throw new ServerError("Match event not found", "NotFound");
      const started = () =>
        new ServerError(
          "Only a planned event can be edited, and this one has already started or is over",
          "MatchEventNotScheduled",
        );
      if (event.status !== "scheduled") throw started();
      // Somebody who doesn't manage the current group can still edit the rest
      if (input.groupId && input.groupId !== event.groupId) {
        await authorizePanelTarget(session, {
          createServer: true,
          groupId: input.groupId,
        });
      }
      await assertSetupAndPlan(projectId, input);

      await withLoginLock(async () => {
        const login = await requireFreeLogin(projectId, times, {
          exceptEventId: eventId,
          preferId: event.loginId,
        });
        const { count } = await db.matchEvents.updateMany({
          where: { id: eventId, projectId, status: "scheduled" },
          data: {
            name: input.name,
            setupId: input.setupId,
            loginId: login.id,
            groupId: input.groupId ?? null,
            serverType: input.serverType,
            location: input.location,
            ...(input.joinPassword !== undefined && {
              joinPassword: input.joinPassword
                ? encryptServerPassword(input.joinPassword)
                : null,
            }),
            includePlugins: input.includePlugins,
            allowFallback: input.allowFallback,
            ...times,
            checkedAt: checkedAtSave(times),
            attempts: 0,
            note: null,
            // A check of the old settings that still runs must not save its result
            leaseToken: null,
            leaseUntil: null,
          },
        });
        if (count === 0) throw started();
      });
      await logAudit(session.user.id, projectId, "cloud.match-event.update", {
        ...input,
        id: eventId,
        joinPassword: input.joinPassword ? "*****" : input.joinPassword,
      });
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
        matchEventFields.pick({ endsAt: true }),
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
          // The warning about the deletion belongs to the old end
          data: { endsAt: end, warnedAt: null },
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

// Loads the setup on a ready server again, for example after its first try failed
export async function reloadMatchSetup(
  projectId: string,
  eventId: string,
): Promise<ServerResponse> {
  assertResourceId(projectId);
  assertResourceId(eventId);
  return doServerActionWithAuth(
    managePermissions(projectId),
    async (session) => {
      const { count } = await getClient().matchEvents.updateMany({
        where: {
          id: eventId,
          projectId,
          status: "ready",
          endRequested: false,
          setupId: { not: null },
        },
        data: { status: "configuring", attempts: 0 },
      });
      if (count === 0) {
        throw new ServerError(
          "The setup can only be loaded again while the server is ready",
          "MatchEventNotReady",
        );
      }
      await logAudit(session.user.id, projectId, "cloud.match-event.reload", {
        id: eventId,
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
