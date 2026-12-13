import type { DashboardWidgetType } from "@/lib/custom-dashboards";
import { routePermissions } from "@/routes";
import {
  IconActivityHeartbeat,
  IconAdjustmentsHorizontal,
  IconHistory,
  IconInfoCircle,
  IconListDetails,
  IconMap2,
  IconMessages,
  IconMessageSearch,
  IconPlaylist,
  IconServer,
  IconShieldLock,
  IconTrophy,
  IconUserCheck,
  IconUsers,
  IconUsersGroup,
  type Icon,
} from "@tabler/icons-react";

// Labels, icons and sizes only; light enough for pages that don't render widgets
export interface WidgetMeta {
  label: string;
  description: string;
  icon: Icon;
  defaultSize: { w: number; h: number };
  minSize: { w: number; h: number };
  // Route permissions (same as the page the content lives on); unset means any viewer
  permission?: string[];
}

export const widgetMeta: Record<DashboardWidgetType, WidgetMeta> = {
  "map-carousel": {
    label: "Map carousel",
    description: "The map rotation, with the running map highlighted.",
    icon: IconMap2,
    defaultSize: { w: 6, h: 8 },
    minSize: { w: 3, h: 6 },
  },
  players: {
    label: "Active round",
    description: "The state of the active round and who is still driving.",
    icon: IconUsers,
    defaultSize: { w: 3, h: 9 },
    minSize: { w: 2, h: 4 },
  },
  rankings: {
    label: "Live ranking",
    description: "Current ranking of the players in the match.",
    icon: IconTrophy,
    defaultSize: { w: 4, h: 10 },
    minSize: { w: 3, h: 4 },
  },
  scores: {
    label: "Match scores",
    description: "Match settings and scores for the running game mode.",
    icon: IconAdjustmentsHorizontal,
    defaultSize: { w: 5, h: 10 },
    minSize: { w: 3, h: 4 },
  },
  "map-info": {
    label: "Map info",
    description: "The running map, its author and medal times.",
    icon: IconInfoCircle,
    defaultSize: { w: 3, h: 9 },
    minSize: { w: 2, h: 5 },
  },
  chat: {
    label: "Chat",
    description: "Live chat of the server, with a box to send messages.",
    icon: IconMessages,
    defaultSize: { w: 4, h: 9 },
    minSize: { w: 2, h: 5 },
  },
  "player-list": {
    label: "Player list",
    description: "Connected players, with moderation actions.",
    icon: IconUserCheck,
    defaultSize: { w: 6, h: 10 },
    minSize: { w: 4, h: 5 },
    permission: routePermissions.servers.players,
  },
  jukebox: {
    label: "Jukebox",
    description: "The jukebox queue and the maps you can add to it.",
    icon: IconPlaylist,
    defaultSize: { w: 6, h: 12 },
    minSize: { w: 4, h: 6 },
    permission: routePermissions.servers.maps,
  },
  "chat-log": {
    label: "Chat log",
    description: "Stored chat history, filtered by player and time.",
    icon: IconMessageSearch,
    defaultSize: { w: 6, h: 10 },
    minSize: { w: 4, h: 6 },
    permission: routePermissions.servers.players,
  },
  watchdog: {
    label: "Health watchdog",
    description: "Detect an unhealthy server and notify or recover it.",
    icon: IconActivityHeartbeat,
    defaultSize: { w: 6, h: 12 },
    minSize: { w: 4, h: 6 },
    permission: routePermissions.servers.watchdog,
  },
  "access-lists": {
    label: "Access lists",
    description: "The banlist, blacklist and guestlist of the server.",
    icon: IconShieldLock,
    defaultSize: { w: 6, h: 10 },
    minSize: { w: 4, h: 6 },
    permission: routePermissions.servers.players,
  },
  "match-settings": {
    label: "Match settings",
    description: "Points, rounds and map limits of the running mode.",
    icon: IconListDetails,
    defaultSize: { w: 5, h: 3 },
    minSize: { w: 3, h: 2 },
  },
  "team-scores": {
    label: "Team scores",
    description: "Team points of the running match in a team mode.",
    icon: IconUsersGroup,
    defaultSize: { w: 5, h: 8 },
    minSize: { w: 3, h: 4 },
  },
  "recent-matches": {
    label: "Recent matches",
    description: "The latest recorded matches of the server.",
    icon: IconHistory,
    defaultSize: { w: 4, h: 9 },
    minSize: { w: 3, h: 4 },
    permission: routePermissions.servers.records.view,
  },
  "server-status": {
    label: "Server status",
    description: "Online state, players, map and mode at a glance.",
    icon: IconServer,
    defaultSize: { w: 3, h: 5 },
    minSize: { w: 2, h: 3 },
  },
};
