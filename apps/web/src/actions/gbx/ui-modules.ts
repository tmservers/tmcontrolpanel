"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession } from "@/lib/actor";
import { assertResourceId } from "@/lib/resource-id";
import { ServerResponse } from "@/types/responses";
import type {
  UiModuleOverride,
  UiModulesApplyResult,
} from "@tmcontrolpanel/shared";
import { resetUiModulesAs, saveUiModulesAs } from "./server-only/ui-modules";

const MODERATOR = (serverId: string) => [
  `servers:${serverId}:moderator`,
  `servers:${serverId}:admin`,
  `group:servers:${serverId}:moderator`,
  `group:servers:${serverId}:admin`,
];

export async function saveUiModules(
  serverId: string,
  script: string,
  modules: UiModuleOverride[],
): Promise<ServerResponse<UiModulesApplyResult>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(MODERATOR(serverId), (session) =>
    saveUiModulesAs(actorFromSession(session), serverId, { script, modules }),
  );
}

export async function resetUiModules(
  serverId: string,
  script: string,
  ids: string[],
): Promise<ServerResponse<UiModulesApplyResult>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(MODERATOR(serverId), (session) =>
    resetUiModulesAs(actorFromSession(session), serverId, { script, ids }),
  );
}
