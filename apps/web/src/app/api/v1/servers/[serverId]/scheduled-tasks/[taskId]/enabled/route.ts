import { setScheduledTaskEnabledAs } from "@/actions/database/server-only/scheduled-tasks";
import { toApiScheduledTask } from "@/lib/public-api/dto";
import { publicApiRoute } from "@/lib/public-api/route";
import { setScheduledTaskEnabled } from "@tmcontrolpanel/shared/public-api";

export const PUT = publicApiRoute(
  setScheduledTaskEnabled,
  async ({ actor, params, body }) => {
    const task = await setScheduledTaskEnabledAs(
      actor,
      params.serverId,
      params.taskId,
      body.enabled,
    );
    return { data: toApiScheduledTask(task) };
  },
);
