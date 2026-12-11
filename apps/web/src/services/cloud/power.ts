import { doServerActionWithAuth } from "@/lib/actions";
import {
  powerWindowSchema,
  type CloudPowerScheduleInput,
} from "@/lib/cloud/power-schedule";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import { ServerError, type ServerResponse } from "@/types/responses";
import "server-only";
import { assertCloudServerId, viewPermissions } from "./servers";

export interface CloudPowerSchedule extends CloudPowerScheduleInput {
  // When the panel last stopped the machine on purpose, if it is still marked
  stoppedOnPurposeAt: string | null;
  // False until the schedule is saved for the first time
  configured: boolean;
}

export const DEFAULT_POWER_SCHEDULE: CloudPowerScheduleInput = {
  enabled: false,
  timezone: "UTC",
  windows: [],
  idleStopMinutes: 0,
};

export async function getCloudPowerSchedule(
  projectId: string,
  serverId: string,
): Promise<ServerResponse<CloudPowerSchedule>> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(viewPermissions(projectId), async () => {
    const machine = await getClient().cloudServers.findFirst({
      where: { projectId, externalId: serverId, deletedAt: null },
      select: { stoppedOnPurposeAt: true, powerSchedule: true },
    });
    if (!machine) {
      throw new ServerError("Server not found", "CloudServerNotFound");
    }
    const row = machine.powerSchedule;
    const windows = Array.isArray(row?.windows) ? row.windows : [];
    return {
      ...(row
        ? {
            enabled: row.enabled,
            timezone: row.timezone,
            idleStopMinutes: row.idleStopMinutes,
            windows: windows.flatMap((w) => {
              const parsed = powerWindowSchema.safeParse(w);
              return parsed.success ? [parsed.data] : [];
            }),
          }
        : DEFAULT_POWER_SCHEDULE),
      stoppedOnPurposeAt: machine.stoppedOnPurposeAt?.toISOString() ?? null,
      configured: !!row,
    };
  });
}
