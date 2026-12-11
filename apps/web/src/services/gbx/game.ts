import { doServerActionWithAuth } from "@/lib/actions";
import { type Actor, actorFromSession, requirePermission } from "@/lib/actor";
import { gbxService, getGbxClient } from "@/lib/gbx-service";
import { ModeScriptInfo } from "@/types/gbx";
import { ServerResponse } from "@/types/responses";
import { serverPermissions } from "@tmcontrolpanel/shared";
import "server-only";

type CurrentAndNext<T> = { CurrentValue: T; NextValue: T };
export type ScriptSettings = { [key: string]: string | number | boolean };

const MODERATOR = (serverId: string) => [
  `servers:${serverId}:moderator`,
  `servers:${serverId}:admin`,
  `group:servers:${serverId}:moderator`,
  `group:servers:${serverId}:admin`,
];

// Game reads for an actor; the panel and the public API both call these

export async function getShowOpponentsAs(
  actor: Actor,
  serverId: string,
): Promise<CurrentAndNext<number>> {
  requirePermission(actor, serverPermissions.moderator, serverId);
  return getGbxClient(serverId).call("GetForceShowAllOpponents");
}

export async function getScriptNameAs(
  actor: Actor,
  serverId: string,
): Promise<CurrentAndNext<string>> {
  requirePermission(actor, serverPermissions.moderator, serverId);
  return getGbxClient(serverId).call("GetScriptName");
}

export async function getModeScriptInfoAs(
  actor: Actor,
  serverId: string,
): Promise<ModeScriptInfo> {
  requirePermission(actor, serverPermissions.moderator, serverId);
  return getGbxClient(serverId).call("GetModeScriptInfo");
}

export async function getModeScriptSettingsAs(
  actor: Actor,
  serverId: string,
): Promise<ScriptSettings> {
  requirePermission(actor, serverPermissions.moderator, serverId);
  return getGbxClient(serverId).call("GetModeScriptSettings");
}

export async function getShowOpponents(
  serverId: string,
): Promise<ServerResponse<CurrentAndNext<number>>> {
  return doServerActionWithAuth(MODERATOR(serverId), (session) =>
    getShowOpponentsAs(actorFromSession(session), serverId),
  );
}

export async function getScriptName(
  serverId: string,
): Promise<ServerResponse<CurrentAndNext<string>>> {
  return doServerActionWithAuth(MODERATOR(serverId), (session) =>
    getScriptNameAs(actorFromSession(session), serverId),
  );
}

export async function getModeScriptInfo(
  serverId: string,
): Promise<ServerResponse<ModeScriptInfo>> {
  return doServerActionWithAuth(MODERATOR(serverId), (session) =>
    getModeScriptInfoAs(actorFromSession(session), serverId),
  );
}

export async function getModeScriptSettings(
  serverId: string,
): Promise<ServerResponse<ScriptSettings>> {
  return doServerActionWithAuth(MODERATOR(serverId), (session) =>
    getModeScriptSettingsAs(actorFromSession(session), serverId),
  );
}

export interface ModeScript {
  info: ModeScriptInfo;
  settings: ScriptSettings;
}

// Info and settings of the running mode script, read together so the form matches its mode
export async function getModeScript(
  serverId: string,
): Promise<ServerResponse<ModeScript>> {
  return doServerActionWithAuth(MODERATOR(serverId), async (session) => {
    const actor = actorFromSession(session);
    const [info, settings] = await Promise.all([
      getModeScriptInfoAs(actor, serverId),
      getModeScriptSettingsAs(actor, serverId),
    ]);
    return { info, settings };
  });
}

export type PauseState = { isPaused: boolean; pauseAvailable: boolean };

// Pause state from the service's live state, used to pick pause or resume
export async function getPauseStateAs(
  actor: Actor,
  serverId: string,
): Promise<PauseState> {
  requirePermission(actor, serverPermissions.moderator, serverId);
  const { liveInfo } = await gbxService.liveSnapshot(serverId);
  return {
    isPaused: liveInfo.isPaused,
    pauseAvailable: liveInfo.pauseAvailable,
  };
}

export async function getPauseState(
  serverId: string,
): Promise<ServerResponse<PauseState>> {
  return doServerActionWithAuth(MODERATOR(serverId), (session) =>
    getPauseStateAs(actorFromSession(session), serverId),
  );
}
