import { runScheduledTaskNowAs } from "@/actions/database/server-only/scheduled-tasks";
import { publicApiRoute } from "@/lib/public-api/route";
import { runScheduledTask } from "@tmcontrolpanel/shared/public-api";

export const POST = publicApiRoute(
  runScheduledTask,
  async ({ actor, params }) => {
    await runScheduledTaskNowAs(actor, params.serverId, params.taskId);
  },
);
