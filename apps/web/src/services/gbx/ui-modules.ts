import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession, requirePermission, type Actor } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { gbxService } from "@/lib/gbx-service";
import { ServerResponse } from "@/types/responses";
import {
  serverPermissions,
  uiModuleOverridesSchema,
  type UiModuleOverride,
  type UiModulesState,
} from "@tmcontrolpanel/shared";
import "server-only";

export interface UiModulesLayout extends UiModulesState {
  // Saved overrides for the current script
  saved: UiModuleOverride[];
}

const MODERATOR = (serverId: string) => [
  `servers:${serverId}:moderator`,
  `servers:${serverId}:admin`,
  `group:servers:${serverId}:moderator`,
  `group:servers:${serverId}:admin`,
];

export async function getSavedUiModules(
  serverId: string,
  script: string,
): Promise<UiModuleOverride[]> {
  const row = await getClient().serverUiModules.findUnique({
    where: { serverId_script: { serverId, script } },
    select: { modules: true },
  });
  if (!row) return [];
  const parsed = uiModuleOverridesSchema.safeParse(row.modules);
  return parsed.success ? parsed.data : [];
}

export async function getUiModulesAs(
  actor: Actor,
  serverId: string,
): Promise<UiModulesLayout> {
  requirePermission(actor, serverPermissions.moderator, serverId);
  const state = await gbxService.getUiModules(serverId);
  const saved = state.script
    ? await getSavedUiModules(serverId, state.script)
    : [];
  return { ...state, saved };
}

export async function getUiModules(
  serverId: string,
): Promise<ServerResponse<UiModulesLayout>> {
  return doServerActionWithAuth(MODERATOR(serverId), (session) =>
    getUiModulesAs(actorFromSession(session), serverId),
  );
}
