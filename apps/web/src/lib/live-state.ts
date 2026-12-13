import type { DetailedPlayerChat, LiveInfo } from "@tmcontrolpanel/shared";

export interface LiveMapInfo {
  map: string;
  mode: string;
}

export interface LiveServerState {
  liveInfo: LiveInfo | null;
  mapInfo: LiveMapInfo | null;
  // Newest first; only messages received since the socket opened
  chatMessages: DetailedPlayerChat[];
}

export const initialLiveServerState = (
  chatMessages: DetailedPlayerChat[] = [],
): LiveServerState => ({ liveInfo: null, mapInfo: null, chatMessages });

const MAX_CHAT_MESSAGES = 500;

function withRound(
  state: LiveServerState,
  round: LiveInfo["activeRound"],
): LiveServerState {
  if (!state.liveInfo) return state;
  return {
    ...state,
    liveInfo: { ...state.liveInfo, activeRound: round },
  };
}

// Applies one message from the live channel (wsPaths.live); unknown types return the same state
export function applyLiveMessage(
  state: LiveServerState,
  type: string,
  data: any,
): LiveServerState {
  switch (type) {
    case "beginMatch":
      return {
        ...state,
        liveInfo: data.info,
        mapInfo: { map: data.info.currentMap, mode: data.info.mode },
      };
    case "personalBest":
    case "endRound":
    case "warmUpStart":
    case "warmUpEnd":
    case "warmUpStartRound":
    case "updatedSettings":
    case "elimination":
      return { ...state, liveInfo: data.info };
    case "playerConnect":
      return { ...state, liveInfo: data.live };
    case "finish":
    case "checkpoint":
    case "beginRound":
    case "giveUp":
    case "playerInfoChanged":
    case "playerDisconnect":
      return withRound(state, data.round);
    case "beginMap":
    case "endMap":
      if (!state.mapInfo) return state;
      return { ...state, mapInfo: { ...state.mapInfo, map: data.mapUid } };
    case "playerUpdated":
      if (!state.liveInfo) return state;
      return {
        ...state,
        liveInfo: {
          ...state.liveInfo,
          players: {
            ...state.liveInfo.players,
            [data.round.login]: data.round,
          },
        },
      };
    case "teamUpdated":
      if (!state.liveInfo) return state;
      return {
        ...state,
        liveInfo: {
          ...state.liveInfo,
          teams: { ...state.liveInfo.teams, [data.team.id]: data.team },
        },
      };
    case "playerChat":
      return {
        ...state,
        chatMessages: [data.chat, ...state.chatMessages].slice(
          0,
          MAX_CHAT_MESSAGES,
        ),
      };
    default:
      return state;
  }
}
