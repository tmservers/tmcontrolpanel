import {
  actorForLogin,
  actorHasPermission,
  requirePermission,
  type Actor,
} from "@/lib/actor";
import {
  ACTIVE_MATCH_EVENT_STATUSES,
  BOOT_TIMEOUT_MINUTES,
  CONFIGURE_TIMEOUT_MINUTES,
  CREATE_ATTEMPTS_BEFORE_NOTICE,
  decideMatchEvent,
  DELETE_WARNING_MINUTES,
  machineChoices,
  machineWindow,
  matchMachineName,
  MAX_CONFIGURE_ATTEMPTS,
  MAX_REPLACEMENTS,
  UNREACHABLE_WARNING_MINUTES,
  type MachineChoice,
  type MatchEventStatus,
} from "@/lib/cloud/match-events";
import type { PlayerActivity } from "@/lib/cloud/power-schedule";
import { getCloudProvider } from "@/lib/cloud/registry";
import type { CloudProvider } from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import {
  gbxService,
  getGbxClient,
  publishServerEvent,
} from "@/lib/gbx-service";
import { logger } from "@/lib/logger";
import { getFileManagerHealth } from "@/lib/managers/file-manager";
import { getRedisClient } from "@/lib/redis";
import {
  decryptServerPassword,
  encryptServerPassword,
} from "@/lib/server-credentials";
import { generateRandomString, getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import type {
  MatchEvents,
  MatchServerLogins,
  Prisma,
} from "@tmcontrolpanel/db";
import { randomUUID } from "node:crypto";
import "server-only";
import { logAudit } from "../../database/server-only/audit-logs";
import { findFreeLogin, loginRejected, withLoginLock } from "./match-logins";
import { applyMatchSetup, restoreAfterRestart } from "./match-setups";
import {
  destroyMachine,
  provisionMachine,
  type ProvisionedMachine,
} from "./provision";

// Short, so another host takes over soon after a crash; renewed while the work runs
const LEASE_MS = 3 * 60_000;
const LEASE_RENEW_MS = 45_000;
// A step that takes longer hangs: its lease runs out and the next pass starts over
const MAX_STEP_MS = 15 * 60_000;
const MINUTE = 60_000;
// After this many failed deletions the planner and the admins hear about it
const DELETE_ATTEMPTS_BEFORE_NOTICE = 3;
const LEFTOVER_ATTEMPTS = 5;
const LAST_PASS_KEY = "match-events:last-pass";

// What may create machines in a project; also needed to plan an event
export const matchEventPermissions = [
  "hetzner:servers:create",
  "hetzner:id:admin",
];

type EventPatch = Prisma.MatchEventsUncheckedUpdateInput;

// Another pass took the event over while this step hung; whatever it did since no longer counts
class LeaseLostError extends Error {
  name = "LeaseLostError";
}

// One scheduler pass. Slow steps hold the event's lease, so passes may overlap.
export async function runMatchEventTick(now = new Date()): Promise<void> {
  await getRedisClient()
    .then((redis) => redis.set(LAST_PASS_KEY, String(now.getTime())))
    .catch(() => undefined);
  const events = await getClient().matchEvents.findMany({
    where: {
      status: { in: [...ACTIVE_MATCH_EVENT_STATUSES] },
      OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }],
    },
  });
  await Promise.all(
    events.map((event) =>
      runEvent(event, now).catch((error) =>
        // One broken event must not stop the others
        logger.warn(
          { meta: { module: "match-events", eventId: event.id }, error },
          "Match event step failed",
        ),
      ),
    ),
  );
}

// Null when no pass ran since Redis started
export async function lastMatchEventPass(): Promise<Date | null> {
  const value = await (await getRedisClient()).get(LAST_PASS_KEY);
  return value ? new Date(Number(value)) : null;
}

async function runEvent(event: MatchEvents, now: Date): Promise<void> {
  const activity =
    event.status === "ready" ? await eventActivity(event) : "unknown";
  const decision = decideMatchEvent({ ...event, activity, now });
  if (!decision.action) {
    if (event.status === "ready") {
      await watchReadyServer(event, activity, decision.lastActiveAt, now);
    }
    return;
  }

  const next: MatchEventStatus | undefined = (
    {
      check: undefined,
      create: "creating",
      configure: "configuring",
      delete: "deleting",
      expire: undefined,
    } as const
  )[decision.action];
  const leaseToken = await claim(event, next, now);
  if (!leaseToken) return;
  const held = { ...event, leaseToken };

  const startedAt = Date.now();
  const renew = setInterval(() => {
    if (Date.now() - startedAt > MAX_STEP_MS) return clearInterval(renew);
    void save(held, { leaseUntil: new Date(Date.now() + LEASE_MS) }).catch(
      () => undefined,
    );
  }, LEASE_RENEW_MS);
  try {
    switch (decision.action) {
      case "expire":
        await finish(held, "failed", "The panel was not running in time");
        break;
      case "check":
        await checkStep(held);
        break;
      case "create":
        await createStep(held);
        break;
      case "configure":
        await configureStep(held);
        break;
      case "delete":
        await deleteStep(held);
        break;
    }
  } finally {
    clearInterval(renew);
    await getClient().matchEvents.updateMany({
      where: { id: event.id, leaseToken },
      data: { leaseUntil: null, leaseToken: null },
    });
  }
}

// Compare-and-set: one host works on an event at a time, and a cancelled event is never picked up
async function claim(
  event: MatchEvents,
  status: MatchEventStatus | undefined,
  now: Date,
): Promise<string | null> {
  const leaseToken = randomUUID();
  const { count } = await getClient().matchEvents.updateMany({
    where: {
      id: event.id,
      status: event.status,
      // Edited after this pass read it: the next pass uses the new settings
      ...(event.status === "scheduled" && { updatedAt: event.updatedAt }),
      OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }],
    },
    data: {
      leaseToken,
      leaseUntil: new Date(Date.now() + LEASE_MS),
      ...(status && { status }),
    },
  });
  return count === 1 ? leaseToken : null;
}

// Every write of a step goes through here, so only the holder of the lease can change the event
async function save(event: MatchEvents, data: EventPatch): Promise<void> {
  const { count } = await getClient().matchEvents.updateMany({
    where: { id: event.id, leaseToken: event.leaseToken },
    data,
  });
  if (count === 0) throw new LeaseLostError("Another pass took over the event");
}

// A server the panel can't reach may have a match on it, so only a reachable one counts as empty
async function eventActivity(event: MatchEvents): Promise<PlayerActivity> {
  const server = event.panelServerId
    ? await getClient().servers.findFirst({
        where: { id: event.panelServerId, deletedAt: null },
        select: { id: true },
      })
    : null;
  // Deleted by hand
  if (!server) return "idle";
  try {
    if (!(await gbxService.serverStatus(server.id)).isConnected) {
      return "unknown";
    }
    // The connection to a machine that lost power can look fine for a long time; only an
    // answer from the game server proves that the player list is current
    await getGbxClient(server.id).call("GetScriptName");
    const live = await gbxService.liveSnapshot(server.id);
    return live.activePlayers.length > 0 ? "busy" : "idle";
  } catch {
    return "unknown";
  }
}

// Keeps track of players, and warns about an outage and about the overtime limit
async function watchReadyServer(
  event: MatchEvents,
  activity: PlayerActivity,
  lastActiveAt: Date | null,
  now: Date,
): Promise<void> {
  // Conditional on what was read, so overlapping passes send each message once
  const update = async (
    where: Prisma.MatchEventsWhereInput,
    data: EventPatch,
  ) =>
    (
      await getClient().matchEvents.updateMany({
        where: { id: event.id, status: "ready", ...where },
        data,
      })
    ).count === 1;

  if (lastActiveAt !== event.lastActiveAt) await update({}, { lastActiveAt });

  if (activity !== "unknown") {
    await watchForRestart(event, update);
    if (event.unreachableSince) {
      await update({}, { unreachableSince: null, outageNoticeAt: null });
      if (event.outageNoticeAt) {
        await notify(event, "is reachable again", "");
      }
    }
  } else if (!event.unreachableSince) {
    await update({ unreachableSince: null }, { unreachableSince: now });
  } else if (
    !event.outageNoticeAt &&
    now.getTime() - event.unreachableSince.getTime() >=
      UNREACHABLE_WARNING_MINUTES * MINUTE &&
    (await update({ outageNoticeAt: null }, { outageNoticeAt: now }))
  ) {
    await notify(
      event,
      "can't be reached",
      `The panel has had no connection for ${UNREACHABLE_WARNING_MINUTES} minutes. The machine is kept.`,
    );
  }

  const left = machineWindow(event).to.getTime() - now.getTime();
  if (
    !event.warnedAt &&
    activity !== "idle" &&
    left <= DELETE_WARNING_MINUTES * MINUTE &&
    (await update({ warnedAt: null }, { warnedAt: now }))
  ) {
    const minutes = Math.max(1, Math.round(left / MINUTE));
    await notify(
      event,
      `is deleted in ${minutes} min`,
      "Its overtime limit is almost reached. Change the end time to keep it longer.",
    );
    await gbxService
      .sendChat(
        event.panelServerId!,
        `This server closes in ${minutes} minutes.`,
      )
      .catch(() => undefined);
  }
}

async function readBootTime(serverId: string): Promise<Date | null> {
  try {
    const { Uptime } = await getGbxClient(serverId).call<{ Uptime: number }>(
      "GetNetworkStats",
    );
    return Number.isFinite(Uptime)
      ? new Date(Date.now() - Uptime * 1000)
      : null;
  } catch {
    return null;
  }
}

async function watchForRestart(
  event: MatchEvents,
  update: (
    where: Prisma.MatchEventsWhereInput,
    data: EventPatch,
  ) => Promise<boolean>,
): Promise<void> {
  const bootedAt = await readBootTime(event.panelServerId!);
  if (!bootedAt) return;
  if (!event.bootedAt) {
    await update({ bootedAt: null }, { bootedAt });
    return;
  }
  // Uptime is in whole seconds, so the boot time moves a little between reads
  if (bootedAt.getTime() - event.bootedAt.getTime() < MINUTE) return;
  if (!(await update({ bootedAt: event.bootedAt }, { bootedAt }))) return;

  let problems: string[];
  try {
    if (!event.setupId) throw new Error("The match setup was deleted");
    problems = await restoreAfterRestart(
      await eventActor(event),
      event.setupId,
      event.panelServerId!,
      event.name,
    );
  } catch (error) {
    problems = [getErrorMessage(error)];
  }
  await auditEvent(event, "cloud.match-event.restarted", { problems });
  await notify(
    event,
    problems.length === 0 ? "restarted" : "restarted and needs attention",
    problems.join("\n") ||
      "It runs the maps, mode and settings of the setup again.",
  );
}

// Looks for problems hours before the start, while somebody can still solve them
async function checkStep(event: MatchEvents): Promise<void> {
  try {
    requirePermission(
      await eventActor(event),
      matchEventPermissions,
      event.projectId,
    );
    if (!event.setupId) {
      throw new ServerError("The match setup was deleted", "NotFound");
    }
    const provider = await getCloudProvider(event.projectId);
    const types = await provider.listServerTypes();
    if (!types.some((type) => type.id === event.serverType)) {
      throw new ServerError(
        `The plan ${event.serverType} is no longer available`,
        "CloudServerTypeUnavailable",
      );
    }
    await workingLogin(event);
    await save(event, { checkedAt: new Date(), attempts: 0, note: null });
  } catch (error) {
    if (error instanceof LeaseLostError) throw error;
    const message = getErrorMessage(error);
    const attempts = event.attempts + 1;
    if (attempts < CREATE_ATTEMPTS_BEFORE_NOTICE) {
      await save(event, { attempts });
      return;
    }
    await save(event, {
      checkedAt: new Date(),
      attempts: 0,
      note: `Check before the start: ${message}`,
    });
    await notify(
      event,
      "has a problem",
      `Solve it before the start: ${message}`,
    );
  }
}

// The planner's current roles count: somebody who lost access can't have machines made for them
async function eventActor(event: MatchEvents): Promise<Actor> {
  const user = event.createdById
    ? await getClient().users.findFirst({
        where: { id: event.createdById, deletedAt: null },
        select: { login: true },
      })
    : null;
  if (!user) {
    throw new ServerError(
      "The user who planned this event no longer exists",
      "Unauthorized",
    );
  }
  return actorForLogin(user.login);
}

// The planned login, or another free one when Nadeo no longer accepts it
async function workingLogin(event: MatchEvents): Promise<MatchServerLogins> {
  const login = event.loginId
    ? await getClient().matchServerLogins.findUnique({
        where: { id: event.loginId },
      })
    : null;
  if (login && !(await loginRejected(login))) return login;
  return withLoginLock(async () => {
    const free = await findFreeLogin(event.projectId, event, {
      exceptEventId: event.id,
      skip: login?.login,
    });
    if (!free.login) {
      throw new ServerError(
        login
          ? `Nadeo rejects the server login ${login.login} and no other login is free. Add it again with the right password.`
          : "The server login was deleted and no other login is free",
        "MatchLoginRejected",
      );
    }
    await save(event, { loginId: free.login.id });
    return free.login;
  });
}

// Every failed attempt and every replaced machine moves on to the next choice
async function chooseMachine(
  event: MatchEvents,
  provider: CloudProvider,
): Promise<MachineChoice> {
  const turn = event.attempts + event.replacements;
  const planned = { serverType: event.serverType, location: event.location };
  if (turn === 0 || !event.allowFallback) return planned;
  const choices = machineChoices(
    planned,
    await provider.listServerTypes(),
    await provider.listLocations(),
  );
  return choices[turn % choices.length];
}

async function createStep(event: MatchEvents): Promise<void> {
  try {
    const actor = await eventActor(event);
    requirePermission(actor, matchEventPermissions, event.projectId);
    if (!event.setupId) {
      throw new ServerError("The match setup was deleted", "NotFound");
    }
    const provider = await getCloudProvider(event.projectId);

    // An earlier attempt, also one that crashed, can leave a server and a machine
    if (event.panelServerId) await removePanelServer(event);
    await removeEventMachines(event, provider);

    const login = await workingLogin(event);
    const choice = await chooseMachine(event, provider);
    const machineName = matchMachineName(event.name, generateRandomString(8));
    await save(event, {
      machineName,
      cloudServerId: null,
      panelServerId: null,
    });
    const machine = await provisionMachine(event.projectId, provider, {
      name: machineName,
      ...choice,
      dediLogin: login.login,
      dediPassword: decryptServerPassword(login.password),
      roomPassword: event.joinPassword
        ? decryptServerPassword(event.joinPassword)
        : undefined,
    });
    try {
      await save(event, {
        cloudServerId: machine.recordId,
        machineCreatedAt: new Date(),
      });
    } catch (error) {
      // Nobody else knows this machine, for example when the event was taken over meanwhile
      await destroyMachine(event.projectId, provider, machine.server.id).catch(
        (cause) =>
          logger.error(
            { meta: { module: "match-events", machineName }, error: cause },
            "Could not delete a match machine without an event",
          ),
      );
      throw error;
    }
    await auditEvent(event, "cloud.match-event.create", {
      machineId: machine.server.id,
      ...choice,
    });

    const notes = [await createPanelServer(event, actor, machine)];
    if (
      choice.serverType !== event.serverType ||
      choice.location !== event.location
    ) {
      notes.push(
        `Runs on ${choice.serverType} at ${choice.location}, because the planned machine could not be used`,
      );
    }
    await save(event, {
      status: "configuring",
      attempts: 0,
      note: notes.filter(Boolean).join("\n") || null,
    });
  } catch (error) {
    if (error instanceof LeaseLostError) throw error;
    const message = getErrorMessage(error);
    const attempts = event.attempts + 1;
    await auditFailure(event, "cloud.match-event.create", attempts, message);
    const permanent =
      error instanceof Error &&
      ["Unauthorized", "NotFound"].includes(error.name);
    if (permanent) {
      const note = `The server could not be created: ${message}`;
      await save(event, { note });
      // Through the delete step, so a half-finished machine never stays behind
      await deleteStep({ ...event, note }, "failed");
      return;
    }
    // Stays "creating": the next pass removes leftovers and tries again until the event ends
    await save(event, { attempts, note: message });
    if (attempts === CREATE_ATTEMPTS_BEFORE_NOTICE) {
      await notify(
        event,
        "is delayed",
        `The panel keeps trying to create it. ${message}`,
      );
    }
  }
}

// The panel's entry for the machine; the planner administers it until the event is over
async function createPanelServer(
  event: MatchEvents,
  actor: Actor,
  { server, ports, credentials }: ProvisionedMachine,
): Promise<string | null> {
  if (!server.ipv4) {
    throw new ServerError("The machine has no public IP", "CloudServerNoIp");
  }
  const db = getClient();
  const group = event.groupId
    ? await db.groups.findFirst({
        where: { id: event.groupId, deletedAt: null },
        select: { id: true },
      })
    : null;
  const groupAllowed =
    !!group &&
    actorHasPermission(actor, ["groups:edit", "groups:id:admin"], group.id);

  // Saved first, so a crash right after can't leave a server the event doesn't know
  const id = randomUUID();
  await save(event, { panelServerId: id });
  await db.servers.create({
    data: {
      id,
      name: event.name,
      description: "",
      host: server.ipv4,
      port: ports.xmlrpc_port,
      user: "SuperAdmin",
      password: encryptServerPassword(credentials.superadmin_password),
      filemanagerUrl: `http://${server.ipv4}:${ports.fm_port}`,
      filemanagerPassword: encryptServerPassword(
        credentials.filemanager_password,
      ),
      userServers: { create: [{ userId: actor.userId!, role: "Admin" }] },
      ...(groupAllowed && {
        groupServers: { create: [{ groupId: group.id }] },
      }),
    },
  });
  await publishServerEvent({ type: "server.created", serverId: id });
  return event.groupId && !groupAllowed
    ? "The server was not added to the group: it was deleted or the planner no longer manages it"
    : null;
}

async function configureStep(event: MatchEvents): Promise<void> {
  const serverId = event.panelServerId;
  const minutes = event.machineCreatedAt
    ? (Date.now() - event.machineCreatedAt.getTime()) / MINUTE
    : Infinity;
  if (!serverId || !event.setupId) {
    return handOver(event, ["The match setup was deleted"]);
  }
  const reachable = await serverReachable(serverId);
  if (!reachable) {
    if (event.readyAt) {
      return handOver(event, [
        "The setup was not loaded again: the server can't be reached",
      ]);
    }
    if (
      reachable === false &&
      minutes > BOOT_TIMEOUT_MINUTES &&
      event.replacements < MAX_REPLACEMENTS
    ) {
      const note = `The machine did not come online within ${BOOT_TIMEOUT_MINUTES} minutes and is being replaced`;
      await auditFailure(event, "cloud.match-event.configure", 1, note);
      await save(event, {
        status: "creating",
        replacements: event.replacements + 1,
        attempts: 0,
        note,
      });
      await notify(event, "is delayed", note);
    } else if (minutes > CONFIGURE_TIMEOUT_MINUTES) {
      await handOver(event, [
        `The server did not come online within ${CONFIGURE_TIMEOUT_MINUTES} minutes; the setup was not applied`,
      ]);
    }
    return;
  }
  try {
    const warnings = await applyMatchSetup(
      await eventActor(event),
      event.setupId,
      serverId,
      { serverName: event.name, includePlugins: event.includePlugins },
    );
    await auditEvent(event, "cloud.match-event.configure", { warnings });
    await handOver(event, warnings, true);
  } catch (error) {
    if (error instanceof LeaseLostError) throw error;
    const message = getErrorMessage(error);
    const attempts = event.attempts + 1;
    await auditFailure(event, "cloud.match-event.configure", attempts, message);
    if (attempts < MAX_CONFIGURE_ATTEMPTS) {
      await save(event, { attempts, note: message });
      return;
    }
    await handOver(event, [`The setup could not be applied: ${message}`]);
  }
}

// Ready also after a failed setup: an admin can still fix the server by hand before the match
async function handOver(
  event: MatchEvents,
  problems: string[],
  applied = false,
): Promise<void> {
  const now = new Date();
  // After a failed or repeated attempt the note is about that attempt, not about the machine
  const keepNote = event.attempts === 0 && !event.readyAt;
  const note = [...(keepNote ? [event.note] : []), ...problems]
    .filter(Boolean)
    .join("\n");
  await save(event, {
    status: "ready",
    readyAt: event.readyAt ?? now,
    lastActiveAt: now,
    bootedAt: event.panelServerId
      ? await readBootTime(event.panelServerId)
      : null,
    attempts: 0,
    note: note || null,
  });
  await notify(
    event,
    problems.length === 0
      ? "is ready"
      : applied
        ? "is ready, with warnings"
        : "needs attention",
    problems.join("\n") || "The maps and settings of the setup are loaded.",
  );
}

// Null when the GBX service doesn't answer, which says nothing about the machine
async function serverReachable(serverId: string): Promise<boolean | null> {
  let connected: boolean;
  try {
    connected = (await gbxService.serverStatus(serverId)).isConnected;
  } catch {
    return null;
  }
  return connected && (await getFileManagerHealth(serverId).catch(() => false));
}

async function deleteStep(
  event: MatchEvents,
  outcome: "done" | "failed" = event.readyAt ? "done" : "failed",
): Promise<void> {
  // "deleting" first: from here on only a finished deletion ends the event
  const alreadyDeleting = event.status === "deleting";
  if (!alreadyDeleting) await save(event, { status: "deleting", attempts: 0 });
  const attempts = (alreadyDeleting ? event.attempts : 0) + 1;
  try {
    // Fresh: a failed create may have stored a machine after this event was read
    const current = await getClient().matchEvents.findUniqueOrThrow({
      where: { id: event.id },
    });
    if (current.panelServerId) await removePanelServer(current);
    await removeEventMachines(
      { ...current, attempts },
      await getCloudProvider(current.projectId),
    );
  } catch (error) {
    if (error instanceof LeaseLostError) throw error;
    const message = getErrorMessage(error);
    await auditFailure(event, "cloud.match-event.delete", attempts, message);
    await save(event, {
      attempts,
      note: `The machine could not be deleted and may still cost money: ${message}`,
    });
    // Retried every minute; a short hiccup of the provider is no news
    if (attempts === DELETE_ATTEMPTS_BEFORE_NOTICE) {
      await notify(
        event,
        "could not be deleted",
        `The panel keeps trying. Check your provider's console, the machine still costs money. ${message}`,
        true,
      );
    }
    return;
  }
  await auditEvent(event, "cloud.match-event.delete", {});
  await finish(
    event,
    event.endRequested && !event.readyAt ? "cancelled" : outcome,
    // While deleting, the note holds the last deletion error
    alreadyDeleting
      ? event.readyAt
        ? null
        : "The server was never ready; its machine was deleted"
      : event.note,
  );
}

async function removePanelServer(event: MatchEvents): Promise<void> {
  const serverId = event.panelServerId!;
  await gbxService.disconnect(serverId).catch(() => undefined);
  const db = getClient();
  const [removed] = await db.$transaction([
    // Soft delete keeps the recorded matches; the IP may belong to somebody else soon
    db.servers.updateMany({
      where: { id: serverId, deletedAt: null },
      data: { deletedAt: new Date() },
    }),
    db.chatMessages.deleteMany({ where: { serverId } }),
  ]);
  if (removed.count > 0) {
    await publishServerEvent({ type: "server.deleted", serverId });
  }
}

// Deletes every machine made for the event: the recorded one and any left by a crash
async function removeEventMachines(
  event: MatchEvents,
  provider: CloudProvider,
): Promise<void> {
  const db = getClient();
  const ids = new Set<string>();
  if (event.cloudServerId) {
    const record = await db.cloudServers.findFirst({
      where: { id: event.cloudServerId, projectId: event.projectId },
      select: { externalId: true },
    });
    if (record) ids.add(record.externalId);
  }
  if (event.machineName) {
    for (const server of await provider.listServers()) {
      if (server.name === event.machineName) ids.add(server.id);
    }
  }
  for (const id of ids) {
    // Hetzner reports deleting a missing server as an error
    if (provider.kind === "hetzner" && !(await provider.getServer(id))) {
      await db.cloudServers.deleteMany({
        where: { projectId: event.projectId, externalId: id },
      });
      continue;
    }
    await destroyMachine(event.projectId, provider, id);
  }
  if (event.machineName) {
    // Accepted is not deleted: only believe it once the provider stops listing the machine
    const left = (await provider.listServers()).find(
      (server) =>
        server.name === event.machineName && server.status !== "deleting",
    );
    if (left) throw new Error("The provider still lists the machine");
    try {
      await provider.releaseLeftovers?.(event.machineName);
    } catch (error) {
      // An access key with an older policy may not list these; that must not block the event
      if (event.attempts < LEFTOVER_ATTEMPTS) throw error;
      logger.warn(
        { meta: { module: "match-events", eventId: event.id }, error },
        "Could not check for a leftover IP address of a match machine",
      );
    }
    // The key row is saved under the requested name before the machine exists
    await db.cloudServers.deleteMany({
      where: { projectId: event.projectId, externalId: event.machineName },
    });
  }
}

async function finish(
  event: MatchEvents,
  status: "done" | "failed" | "cancelled",
  note: string | null,
): Promise<void> {
  await save(event, {
    status,
    note,
    finishedAt: new Date(),
    joinPassword: null,
  });
  if (status === "failed") {
    await notify(event, "did not start", note ?? "");
  } else if (status === "done") {
    await notify(
      event,
      "is over",
      "The machine was deleted. Download the results on the match events page.",
    );
  }
}

async function auditEvent(
  event: MatchEvents,
  action: string,
  details: Prisma.InputJsonObject,
  error?: string,
): Promise<void> {
  await logAudit(
    null,
    event.projectId,
    action,
    { eventId: event.id, name: event.name, ...details },
    error?.slice(-100),
  );
}

// A retry every minute must not fill the audit log
async function auditFailure(
  event: MatchEvents,
  action: string,
  attempts: number,
  error: string,
): Promise<void> {
  if (attempts > 3 && attempts % 60 !== 0) return;
  await auditEvent(event, action, { attempts }, error);
}

// Panel admins also hear about machines that keep costing money, and stand in for a deleted planner
async function notify(
  event: MatchEvents,
  what: string,
  description: string,
  admins = false,
): Promise<void> {
  const db = getClient();
  const users = new Set(event.createdById ? [event.createdById] : []);
  if (admins || users.size === 0) {
    const found = await db.users.findMany({
      where: { admin: true, deletedAt: null },
      select: { id: true },
    });
    for (const user of found) users.add(user.id);
  }
  await db.notifications
    .createMany({
      data: [...users].map((userId) => ({
        userId,
        type: "match-event",
        message: `Match server ${event.name} ${what}`.slice(0, 191),
        description: description.slice(0, 191),
      })),
    })
    .catch((error) =>
      logger.warn(
        { meta: { module: "match-events", eventId: event.id }, error },
        "Could not notify about a match event",
      ),
    );
}
