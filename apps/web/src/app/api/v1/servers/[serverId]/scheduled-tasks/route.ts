import { createScheduledTaskAs } from "@/actions/database/server-only/scheduled-tasks";
import { toApiScheduledTask } from "@/lib/public-api/dto";
import { publicApiRoute } from "@/lib/public-api/route";
import { getScheduledTasksAs } from "@/services/database/scheduled-tasks";
import {
  createScheduledTask,
  listScheduledTasks,
} from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listScheduledTasks,
  async ({ actor, params }) => {
    const tasks = await getScheduledTasksAs(actor, params.serverId);
    return { data: tasks.map(toApiScheduledTask) };
  },
);

export const POST = publicApiRoute(
  createScheduledTask,
  async ({ actor, params, body }) => {
    const task = await createScheduledTaskAs(actor, params.serverId, body);
    return { data: toApiScheduledTask(task) };
  },
);
