import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession, requirePermission, type Actor } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import { ServerError, ServerResponse } from "@/types/responses";
import { Prisma } from "@tmcontrolpanel/db";
import {
  scheduleFromColumns,
  type ScheduledTaskSchedule,
  type ScheduledTaskStatus,
  type ScheduledTaskType,
} from "@tmcontrolpanel/shared";
import "server-only";

export const scheduledTaskPermissions = (serverId: string) => [
  `servers:${serverId}:admin`,
  `group:servers:${serverId}:admin`,
];

export const scheduledTaskSelect =
  Prisma.validator<Prisma.ScheduledTasksSelect>()({
    id: true,
    name: true,
    type: true,
    params: true,
    cron: true,
    intervalMinutes: true,
    timezone: true,
    enabled: true,
    nextRunAt: true,
    lastRunAt: true,
    lastStatus: true,
    lastError: true,
    lastDurationMs: true,
    createdAt: true,
  });

type ScheduledTaskRecord = Prisma.ScheduledTasksGetPayload<{
  select: typeof scheduledTaskSelect;
}>;

export interface ScheduledTaskRow {
  id: string;
  name: string;
  type: ScheduledTaskType;
  params: Record<string, unknown>;
  schedule: ScheduledTaskSchedule | null;
  enabled: boolean;
  nextRunAt: Date | null;
  lastRunAt: Date | null;
  lastStatus: ScheduledTaskStatus | null;
  lastError: string | null;
  lastDurationMs: number | null;
  createdAt: Date;
}

export function toScheduledTaskRow(
  task: ScheduledTaskRecord,
): ScheduledTaskRow {
  return {
    id: task.id,
    name: task.name,
    type: task.type as ScheduledTaskType,
    params:
      task.params && typeof task.params === "object"
        ? (task.params as Record<string, unknown>)
        : {},
    schedule: scheduleFromColumns(task),
    enabled: task.enabled,
    nextRunAt: task.nextRunAt,
    lastRunAt: task.lastRunAt,
    lastStatus: task.lastStatus as ScheduledTaskStatus | null,
    lastError: task.lastError,
    lastDurationMs: task.lastDurationMs,
    createdAt: task.createdAt,
  };
}

export async function getScheduledTasks(
  serverId: string,
): Promise<ServerResponse<ScheduledTaskRow[]>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(scheduledTaskPermissions(serverId), (session) =>
    getScheduledTasksAs(actorFromSession(session), serverId),
  );
}

export async function getScheduledTasksAs(
  actor: Actor,
  serverId: string,
): Promise<ScheduledTaskRow[]> {
  assertResourceId(serverId);
  requirePermission(actor, scheduledTaskPermissions(serverId), serverId);
  const tasks = await getClient().scheduledTasks.findMany({
    where: { serverId, deletedAt: null },
    select: scheduledTaskSelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return tasks.map(toScheduledTaskRow);
}

// The task must belong to the server named in the request
export async function findScheduledTask(serverId: string, taskId: string) {
  assertResourceId(taskId);
  const task = await getClient().scheduledTasks.findFirst({
    where: { id: taskId, serverId, deletedAt: null },
    select: scheduledTaskSelect,
  });
  if (!task) throw new ServerError("Scheduled task not found", "NotFound");
  return task;
}

export async function getScheduledTaskAs(
  actor: Actor,
  serverId: string,
  taskId: string,
): Promise<ScheduledTaskRow> {
  assertResourceId(serverId);
  requirePermission(actor, scheduledTaskPermissions(serverId), serverId);
  return toScheduledTaskRow(await findScheduledTask(serverId, taskId));
}
