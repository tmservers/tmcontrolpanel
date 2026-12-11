import { requirePermission, type Actor } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { publishServerEvent } from "@/lib/gbx-service";
import { assertResourceId } from "@/lib/resource-id";
import {
  findScheduledTask,
  scheduledTaskPermissions,
  scheduledTaskSelect,
  toScheduledTaskRow,
  type ScheduledTaskRow,
} from "@/services/database/scheduled-tasks";
import { ServerError } from "@/types/responses";
import {
  nextOccurrence,
  scheduleToColumns,
  scheduledTaskActionSchema,
  scheduledTaskScheduleSchema,
} from "@tmcontrolpanel/shared";
import "server-only";
import { z } from "zod";
import { withAudit } from "./audit-logs";

const MAX_TASKS_PER_SERVER = 50;

const taskInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  action: scheduledTaskActionSchema,
  schedule: scheduledTaskScheduleSchema,
  enabled: z.boolean(),
});

export type ScheduledTaskInput = z.input<typeof taskInputSchema>;

function parse<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new ServerError(
      parsed.error.issues.map((i) => i.message).join("; "),
      "ValidationError",
    );
  }
  return parsed.data;
}

function toData(values: z.output<typeof taskInputSchema>) {
  return {
    name: values.name,
    type: values.action.type,
    params: values.action.params,
    ...scheduleToColumns(values.schedule),
    enabled: values.enabled,
    // A changed or re-enabled schedule starts from now, so it never counts as missed
    nextRunAt: values.enabled
      ? nextOccurrence(values.schedule, new Date())
      : null,
  };
}

function authorize(actor: Actor, serverId: string) {
  assertResourceId(serverId);
  requirePermission(actor, scheduledTaskPermissions(serverId), serverId);
}

async function requireServer(serverId: string) {
  const server = await getClient().servers.findFirst({
    where: { id: serverId, deletedAt: null },
    select: { id: true },
  });
  if (!server) throw new ServerError("Server not found", "NotFound");
}

// The service owning the server re-reads its tasks; the DB write already succeeded
const notifyService = (serverId: string) =>
  publishServerEvent({ type: "server.tasks.updated", serverId });

export async function createScheduledTaskAs(
  actor: Actor,
  serverId: string,
  input: ScheduledTaskInput,
): Promise<ScheduledTaskRow> {
  authorize(actor, serverId);
  const values = parse(taskInputSchema, input);
  await requireServer(serverId);
  const count = await getClient().scheduledTasks.count({
    where: { serverId, deletedAt: null },
  });
  if (count >= MAX_TASKS_PER_SERVER) {
    throw new ServerError(
      `A server can have at most ${MAX_TASKS_PER_SERVER} scheduled tasks`,
      "LimitReached",
    );
  }

  const task = await withAudit(
    (tx) =>
      tx.scheduledTasks.create({
        data: { serverId, ...toData(values) },
        select: scheduledTaskSelect,
      }),
    (created) => [
      actor.userId,
      serverId,
      "server.scheduled-tasks.create",
      {
        id: created.id,
        name: values.name,
        action: values.action,
        schedule: values.schedule,
        enabled: values.enabled,
      },
    ],
  );
  await notifyService(serverId);
  return toScheduledTaskRow(task);
}

export async function updateScheduledTaskAs(
  actor: Actor,
  serverId: string,
  taskId: string,
  input: ScheduledTaskInput,
): Promise<ScheduledTaskRow> {
  authorize(actor, serverId);
  const values = parse(taskInputSchema, input);
  await findScheduledTask(serverId, taskId);

  const task = await withAudit(
    (tx) =>
      tx.scheduledTasks.update({
        where: { id: taskId },
        data: toData(values),
        select: scheduledTaskSelect,
      }),
    () => [
      actor.userId,
      serverId,
      "server.scheduled-tasks.update",
      {
        id: taskId,
        name: values.name,
        action: values.action,
        schedule: values.schedule,
        enabled: values.enabled,
      },
    ],
  );
  await notifyService(serverId);
  return toScheduledTaskRow(task);
}

export async function setScheduledTaskEnabledAs(
  actor: Actor,
  serverId: string,
  taskId: string,
  enabled: boolean,
): Promise<ScheduledTaskRow> {
  authorize(actor, serverId);
  const enable = parse(z.boolean(), enabled);
  const existing = await findScheduledTask(serverId, taskId);
  const schedule = toScheduledTaskRow(existing).schedule;
  if (enable && !schedule) {
    throw new ServerError("Task has no valid schedule", "ValidationError");
  }

  const task = await withAudit(
    (tx) =>
      tx.scheduledTasks.update({
        where: { id: taskId },
        data: {
          enabled: enable,
          nextRunAt:
            enable && schedule ? nextOccurrence(schedule, new Date()) : null,
        },
        select: scheduledTaskSelect,
      }),
    () => [
      actor.userId,
      serverId,
      enable
        ? "server.scheduled-tasks.enable"
        : "server.scheduled-tasks.disable",
      { id: taskId, name: existing.name },
    ],
  );
  await notifyService(serverId);
  return toScheduledTaskRow(task);
}

// Makes the task due now; the owning worker runs it on its next pass, within seconds
export async function runScheduledTaskNowAs(
  actor: Actor,
  serverId: string,
  taskId: string,
): Promise<void> {
  authorize(actor, serverId);
  const existing = await findScheduledTask(serverId, taskId);
  if (!existing.enabled) {
    throw new ServerError("Enable the task first", "TaskDisabled");
  }
  await withAudit(
    (tx) =>
      tx.scheduledTasks.update({
        where: { id: taskId },
        data: { nextRunAt: new Date() },
      }),
    () => [
      actor.userId,
      serverId,
      "server.scheduled-tasks.run-now",
      { id: taskId, name: existing.name },
    ],
  );
  await notifyService(serverId);
}

export async function deleteScheduledTaskAs(
  actor: Actor,
  serverId: string,
  taskId: string,
): Promise<void> {
  authorize(actor, serverId);
  const existing = await findScheduledTask(serverId, taskId);
  await withAudit(
    (tx) =>
      tx.scheduledTasks.update({
        where: { id: taskId },
        data: { deletedAt: new Date(), enabled: false, nextRunAt: null },
      }),
    () => [
      actor.userId,
      serverId,
      "server.scheduled-tasks.delete",
      { id: taskId, name: existing.name, type: existing.type },
    ],
  );
  await notifyService(serverId);
}
