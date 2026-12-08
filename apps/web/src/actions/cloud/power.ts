"use server";
import { doServerActionWithAuth } from "@/lib/actions";
import { parseInput } from "@/lib/admin-inputs";
import {
  cloudPowerScheduleSchema,
  inPowerWindow,
  type CloudPowerScheduleInput,
} from "@/lib/cloud/power-schedule";
import { getCloudProvider } from "@/lib/cloud/registry";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import { assertCloudServerId } from "@/services/cloud/servers";
import { ServerError, type ServerResponse } from "@/types/responses";
import { logAudit } from "../database/server-only/audit-logs";

export async function saveCloudPowerSchedule(
  projectId: string,
  serverId: string,
  data: CloudPowerScheduleInput,
): Promise<ServerResponse> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(
    ["hetzner:servers:manage", `hetzner:${projectId}:admin`],
    async (session) => {
      const input = parseInput(cloudPowerScheduleSchema, data);
      const provider = await getCloudProvider(projectId);
      if (!provider.capabilities.schedules) {
        throw new ServerError(
          "Schedules are not available for this provider",
          "CloudCapabilityUnsupported",
        );
      }
      // The credentials scope the lookup, so a found server belongs to this project
      if (!(await provider.getServer(serverId))) {
        throw new ServerError("Server not found", "CloudServerNotFound");
      }
      const machine = await getClient().cloudServers.findFirst({
        where: { projectId, externalId: serverId, deletedAt: null },
        select: { id: true },
      });
      if (!machine) {
        throw new ServerError("Server not found", "CloudServerNotFound");
      }

      // Recording the current window state means the schedule acts from its next start or stop
      const values = {
        enabled: input.enabled,
        timezone: input.timezone,
        windows: input.windows,
        idleStopMinutes: input.idleStopMinutes,
        scheduleState:
          input.enabled && input.windows.length > 0
            ? inPowerWindow(input.windows, input.timezone, new Date())
              ? "on"
              : "off"
            : null,
        lastActiveAt: null,
      };
      await getClient().cloudPowerSchedules.upsert({
        where: { cloudServerId: machine.id },
        create: { cloudServerId: machine.id, ...values },
        update: values,
      });
      await logAudit(
        session.user.id,
        projectId,
        "cloud.server.schedule.update",
        {
          id: serverId,
          ...input,
        },
      );
    },
  );
}
