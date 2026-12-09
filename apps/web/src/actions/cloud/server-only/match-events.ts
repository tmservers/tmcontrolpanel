import {
  actorForLogin,
  actorHasPermission,
  requirePermission,
  type Actor,
} from "@/lib/actor";
import {
  ACTIVE_MATCH_EVENT_STATUSES,
  CONFIGURE_TIMEOUT_MINUTES,
  decideMatchEvent,
  matchMachineName,
  MAX_CONFIGURE_ATTEMPTS,
  MAX_CREATE_ATTEMPTS,
  type MatchEventStatus,
} from "@/lib/cloud/match-events";
import type { PlayerActivity } from "@/lib/cloud/power-schedule";
import { getCloudProvider } from "@/lib/cloud/registry";
import type { CloudProvider } from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { gbxService, publishServerEvent } from "@/lib/gbx-service";
import { logger } from "@/lib/logger";
import { getFileManagerHealth } from "@/lib/managers/file-manager";
import {
  decryptServerPassword,
  encryptServerPassword,
} from "@/lib/server-credentials";
import { generateRandomString, getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import type { MatchEvents, Prisma } from "@tmcontrolpanel/db";
import "server-only";
import { logAudit } from "../../database/server-only/audit-logs";
import { applyMatchSetup } from "./match-setups";
import { serversActivity } from "./power";
import {
  destroyMachine,
  provisionMachine,
  type ProvisionedMachine,
} from "./provision";

// Short, so another host takes over soon after a crash; renewed while the work runs
const LEASE_MS = 5 * 60_000;
const LEASE_RENEW_MS = 60_000;
const MINUTE = 60_000;

// What may create machines in a project; also needed to plan an event
export const matchEventPermissions = [
  "hetzner:servers:create",
  "hetzner:id:admin",
];

type EventPatch = Prisma.MatchEventsUncheckedUpdateInput;

// One scheduler pass. Slow steps hold the event's lease, so passes may overlap.
export async function runMatchEventTick(now = new Date()): Promise<void> {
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

async function runEvent(event: MatchEvents, now: Date): Promise<void> {
  const decision = decideMatchEvent({
    ...event,
    activity: event.status === "ready" ? await eventActivity(event) : "unknown",
    now,
  });
  if (!decision.action) {
    if (decision.lastActiveAt !== event.lastActiveAt) {
      await getClient().matchEvents.updateMany({
        where: { id: event.id, status: event.status },
        data: { lastActiveAt: decision.lastActiveAt },
      });
    }
    return;
  }

  const next: MatchEventStatus | undefined = (
    {
      create: "creating",
      configure: "configuring",
      delete: "deleting",
      expire: undefined,
    } as const
  )[decision.action];
  if (!(await claim(event, next, now))) return;

  const renew = setInterval(() => {
    void patchEvent(event.id, {
      leaseUntil: new Date(Date.now() + LEASE_MS),
    }).catch(() => undefined);
  }, LEASE_RENEW_MS);
  try {
    switch (decision.action) {
      case "expire":
        await finish(event, "failed", "The panel was not running in time");
        break;
      case "create":
        await createStep(event);
        break;
      case "configure":
        await configureStep(event);
        break;
      case "delete":
        await deleteStep(event);
        break;
    }
  } finally {
    clearInterval(renew);
    await patchEvent(event.id, { leaseUntil: null });
  }
}

// Compare-and-set: one host works on an event at a time, and a cancelled event is never picked up
async function claim(
  event: MatchEvents,
  status: MatchEventStatus | undefined,
  now: Date,
): Promise<boolean> {
  const { count } = await getClient().matchEvents.updateMany({
    where: {
      id: event.id,
      status: event.status,
      OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }],
    },
    data: {
      leaseUntil: new Date(Date.now() + LEASE_MS),
      ...(status && { status }),
    },
  });
  return count === 1;
}

async function patchEvent(id: string, data: EventPatch): Promise<void> {
  await getClient().matchEvents.updateMany({ where: { id }, data });
}

// Nobody can play on a server or machine that was deleted by hand
async function eventActivity(event: MatchEvents): Promise<PlayerActivity> {
  const server = event.panelServerId
    ? await getClient().servers.findFirst({
        where: { id: event.panelServerId, deletedAt: null },
        select: { id: true },
      })
    : null;
  return server ? serversActivity([server.id]) : "idle";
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

async function createStep(event: MatchEvents): Promise<void> {
  const db = getClient();
  try {
    const actor = await eventActor(event);
    requirePermission(actor, matchEventPermissions, event.projectId);
    const login = event.loginId
      ? await db.matchServerLogins.findUnique({ where: { id: event.loginId } })
      : null;
    if (!login || !event.setupId) {
      throw new ServerError(
        "The server login or match setup was deleted",
        "NotFound",
      );
    }
    const provider = await getCloudProvider(event.projectId);

    // A crash during an earlier attempt can leave a machine the event doesn't know
    await removeEventMachines(event, provider);

    const machineName = matchMachineName(event.name, generateRandomString(8));
    await patchEvent(event.id, {
      machineName,
      cloudServerId: null,
      panelServerId: null,
    });
    const machine = await provisionMachine(event.projectId, provider, {
      name: machineName,
      serverType: event.serverType,
      location: event.location,
      dediLogin: login.login,
      dediPassword: decryptServerPassword(login.password),
      roomPassword: event.joinPassword
        ? decryptServerPassword(event.joinPassword)
        : undefined,
    });
    await patchEvent(event.id, {
      cloudServerId: machine.recordId,
      machineCreatedAt: new Date(),
    });
    await auditEvent(event, "cloud.match-event.create", {
      machineId: machine.server.id,
    });

    const panel = await createPanelServer(event, actor, machine);
    await patchEvent(event.id, {
      panelServerId: panel.id,
      status: "configuring",
      attempts: 0,
      note: panel.note,
    });
  } catch (error) {
    const message = getErrorMessage(error);
    const attempts = event.attempts + 1;
    await auditEvent(event, "cloud.match-event.create", { attempts }, message);
    const permanent =
      error instanceof Error &&
      ["Unauthorized", "NotFound", "CloudServerTypeUnavailable"].includes(
        error.name,
      );
    if (!permanent && attempts < MAX_CREATE_ATTEMPTS) {
      // Stays "creating": the next pass removes leftovers and tries again
      await patchEvent(event.id, { attempts, note: message });
      return;
    }
    const reason = `The server could not be created: ${message}`;
    // Through the delete step, so a half-finished machine never stays behind
    await patchEvent(event.id, { attempts: 0, note: reason });
    await notify(event, "could not be created", message);
    await deleteStep({ ...event, note: reason }, "failed");
  }
}

// The panel's entry for the machine; the planner administers it until the event is over
async function createPanelServer(
  event: MatchEvents,
  actor: Actor,
  { server, ports, credentials }: ProvisionedMachine,
): Promise<{ id: string; note: string | null }> {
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

  const created = await db.servers.create({
    data: {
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
    select: { id: true },
  });
  await publishServerEvent({ type: "server.created", serverId: created.id });
  return {
    id: created.id,
    note:
      event.groupId && !groupAllowed
        ? "The server was not added to the group: it was deleted or the planner no longer manages it"
        : null,
  };
}

async function configureStep(event: MatchEvents): Promise<void> {
  const serverId = event.panelServerId;
  const timedOut =
    !event.machineCreatedAt ||
    Date.now() - event.machineCreatedAt.getTime() >
      CONFIGURE_TIMEOUT_MINUTES * MINUTE;
  if (!serverId || !event.setupId) {
    return handOver(event, ["The match setup was deleted"]);
  }
  if (!(await serverReachable(serverId))) {
    if (timedOut) {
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
    const message = getErrorMessage(error);
    const attempts = event.attempts + 1;
    await auditEvent(
      event,
      "cloud.match-event.configure",
      { attempts },
      message,
    );
    if (!timedOut && attempts < MAX_CONFIGURE_ATTEMPTS) {
      await patchEvent(event.id, { attempts, note: message });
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
  // After a failed attempt the note holds that error, which a later success makes stale
  const keepNote = !applied || event.attempts === 0;
  const note = [...(keepNote ? [event.note] : []), ...problems]
    .filter(Boolean)
    .join("\n");
  await patchEvent(event.id, {
    status: "ready",
    readyAt: now,
    lastActiveAt: now,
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

async function serverReachable(serverId: string): Promise<boolean> {
  try {
    const status = await gbxService.serverStatus(serverId);
    return status.isConnected && (await getFileManagerHealth(serverId));
  } catch {
    return false;
  }
}

async function deleteStep(
  event: MatchEvents,
  outcome: "done" | "failed" = event.readyAt ? "done" : "failed",
): Promise<void> {
  // "deleting" first: from here on only a finished deletion ends the event
  const alreadyDeleting = event.status === "deleting";
  await patchEvent(event.id, { status: "deleting" });
  try {
    // Fresh: a failed create may have stored a machine after this event was read
    const current = await getClient().matchEvents.findUniqueOrThrow({
      where: { id: event.id },
    });
    if (current.panelServerId) await removePanelServer(current);
    await removeEventMachines(
      current,
      await getCloudProvider(current.projectId),
    );
  } catch (error) {
    const message = getErrorMessage(error);
    await auditEvent(event, "cloud.match-event.delete", {}, message);
    await patchEvent(event.id, {
      attempts: event.attempts + 1,
      note: `The machine could not be deleted and may still cost money: ${message}`,
    });
    // Retried every minute; one message is enough
    if (!alreadyDeleting) {
      await notify(
        event,
        "could not be deleted",
        `The panel keeps trying. Check your provider's console, the machine still costs money. ${message}`,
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
  // The key row is saved under the requested name before the machine exists
  if (event.machineName) {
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
  await patchEvent(event.id, {
    status,
    note,
    finishedAt: new Date(),
    joinPassword: null,
  });
  if (status === "failed" && event.status === "scheduled") {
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

async function notify(
  event: MatchEvents,
  what: string,
  description: string,
): Promise<void> {
  if (!event.createdById) return;
  await getClient()
    .notifications.create({
      data: {
        userId: event.createdById,
        type: "match-event",
        message: `Match server ${event.name} ${what}`.slice(0, 191),
        description: description.slice(0, 191),
      },
    })
    .catch((error) =>
      logger.warn(
        { meta: { module: "match-events", eventId: event.id }, error },
        "Could not notify about a match event",
      ),
    );
}
