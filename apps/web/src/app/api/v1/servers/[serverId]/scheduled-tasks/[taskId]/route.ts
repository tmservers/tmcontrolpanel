import {
  deleteScheduledTaskAs,
  updateScheduledTaskAs,
} from "@/actions/database/server-only/scheduled-tasks";
import { toApiScheduledTask } from "@/lib/public-api/dto";
import { publicApiRoute } from "@/lib/public-api/route";
import { getScheduledTaskAs } from "@/services/database/scheduled-tasks";
import {
  deleteScheduledTask,
  getScheduledTask,
  updateScheduledTask,
} from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  getScheduledTask,
  async ({ actor, params }) => {
    const task = await getScheduledTaskAs(
      actor,
      params.serverId,
      params.taskId,
    );
    return { data: toApiScheduledTask(task) };
  },
);

export const PUT = publicApiRoute(
  updateScheduledTask,
  async ({ actor, params, body }) => {
    const task = await updateScheduledTaskAs(
      actor,
      params.serverId,
      params.taskId,
      body,
    );
    return { data: toApiScheduledTask(task) };
  },
);

export const DELETE = publicApiRoute(
  deleteScheduledTask,
  async ({ actor, params }) => {
    await deleteScheduledTaskAs(actor, params.serverId, params.taskId);
  },
);
