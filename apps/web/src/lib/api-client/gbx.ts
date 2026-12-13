import type * as Advanced from "@/services/gbx/advanced";
import type * as Game from "@/services/gbx/game";
import type * as MapActions from "@/services/gbx/map";
import type * as Player from "@/services/gbx/player";
import type * as Server from "@/services/gbx/server";
import type * as ServerPlugin from "@/services/gbx/server-plugin";
import type * as UiModules from "@/services/gbx/ui-modules";
import { apiGet } from "./http";

const server = (serverId: string) =>
  `/api/servers/${encodeURIComponent(serverId)}`;

export const getPlayerList = (
  serverId: string,
): ReturnType<typeof Player.getPlayerList> =>
  apiGet(`${server(serverId)}/players`);

export const getBanList = (
  serverId: string,
): ReturnType<typeof Player.getBanList> =>
  apiGet(`${server(serverId)}/banlist`);

export const getBlacklist = (
  serverId: string,
): ReturnType<typeof Player.getBlacklist> =>
  apiGet(`${server(serverId)}/blacklist`);

export const getGuestlist = (
  serverId: string,
): ReturnType<typeof Player.getGuestlist> =>
  apiGet(`${server(serverId)}/guestlist`);

export const getJukebox = (
  serverId: string,
): ReturnType<typeof MapActions.getJukebox> =>
  apiGet(`${server(serverId)}/jukebox`);

export const getLocalMaps = (
  serverId: string,
): ReturnType<typeof Server.getLocalMaps> =>
  apiGet(`${server(serverId)}/local-maps`);

export const getServerSettings = (
  serverId: string,
): ReturnType<typeof Server.getServerSettings> =>
  apiGet(`${server(serverId)}/settings`);

export const getServerPlugin = (
  serverId: string,
): ReturnType<typeof ServerPlugin.getServerPlugin> =>
  apiGet(`${server(serverId)}/server-plugin`);

export const getUiModules = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof UiModules.getUiModules> =>
  apiGet(`${server(serverId)}/ui-modules`, undefined, { signal });

export const getModeScript = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Game.getModeScript> =>
  apiGet(`${server(serverId)}/mode-script`, undefined, { signal });

export const getPauseState = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Game.getPauseState> =>
  apiGet(`${server(serverId)}/pause-state`, undefined, { signal });

export const getScriptName = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Game.getScriptName> =>
  apiGet(`${server(serverId)}/script-name`, undefined, { signal });

export const getChatHistory = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Advanced.getChatHistory> =>
  apiGet(`${server(serverId)}/chat-history`, undefined, { signal });

export const getServerPlayerInfo = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Advanced.getServerPlayerInfo> =>
  apiGet(`${server(serverId)}/server-player-info`, undefined, { signal });

export const getCurrentMapIndex = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof MapActions.getCurrentMapIndex> =>
  apiGet(`${server(serverId)}/current-map-index`, undefined, { signal });
