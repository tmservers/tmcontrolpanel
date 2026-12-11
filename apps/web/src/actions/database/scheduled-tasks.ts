"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession } from "@/lib/actor";
import { assertResourceId } from "@/lib/resource-id";
import {
  scheduledTaskPermissions,
  type ScheduledTaskRow,
} from "@/services/database/scheduled-tasks";
import { ServerResponse } from "@/types/responses";
import {
  createScheduledTaskAs,
  deleteScheduledTaskAs,
  runScheduledTaskNowAs,
  type ScheduledTaskInput,
  setScheduledTaskEnabledAs,
  updateScheduledTaskAs,
} from "./server-only/scheduled-tasks";

export async function createScheduledTask(
  serverId: string,
  input: ScheduledTaskInput,
): Promise<ServerResponse<ScheduledTaskRow>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(scheduledTaskPermissions(serverId), (session) =>
    createScheduledTaskAs(actorFromSession(session), serverId, input),
  );
}

export async function updateScheduledTask(
  serverId: string,
  taskId: string,
  input: ScheduledTaskInput,
): Promise<ServerResponse<ScheduledTaskRow>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(scheduledTaskPermissions(serverId), (session) =>
    updateScheduledTaskAs(actorFromSession(session), serverId, taskId, input),
  );
}

export async function setScheduledTaskEnabled(
  serverId: string,
  taskId: string,
  enabled: boolean,
): Promise<ServerResponse<ScheduledTaskRow>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(scheduledTaskPermissions(serverId), (session) =>
    setScheduledTaskEnabledAs(
      actorFromSession(session),
      serverId,
      taskId,
      enabled,
    ),
  );
}

export async function runScheduledTaskNow(
  serverId: string,
  taskId: string,
): Promise<ServerResponse> {
  assertResourceId(serverId);
  return doServerActionWithAuth(scheduledTaskPermissions(serverId), (session) =>
    runScheduledTaskNowAs(actorFromSession(session), serverId, taskId),
  );
}

export async function deleteScheduledTask(
  serverId: string,
  taskId: string,
): Promise<ServerResponse> {
  assertResourceId(serverId);
  return doServerActionWithAuth(scheduledTaskPermissions(serverId), (session) =>
    deleteScheduledTaskAs(actorFromSession(session), serverId, taskId),
  );
}
