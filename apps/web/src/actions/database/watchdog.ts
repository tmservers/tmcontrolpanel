"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession } from "@/lib/actor";
import { assertResourceId } from "@/lib/resource-id";
import { watchdogPermissions } from "@/services/database/watchdog";
import { ServerResponse } from "@/types/responses";
import type { WatchdogSettings } from "@tmcontrolpanel/shared";
import { saveServerWatchdogAs } from "./server-only/watchdog";

export async function saveServerWatchdog(
  serverId: string,
  input: WatchdogSettings,
): Promise<ServerResponse<WatchdogSettings>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(watchdogPermissions(serverId), (session) =>
    saveServerWatchdogAs(actorFromSession(session), serverId, input),
  );
}
