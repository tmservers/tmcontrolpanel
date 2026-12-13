import type { DashboardWidgetType } from "@/lib/custom-dashboards";
import {
  IconAdjustmentsHorizontal,
  IconInfoCircle,
  IconMap2,
  IconMessages,
  IconTrophy,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";
import type { ComponentType } from "react";
import ChatWidget from "./chat-widget";
import MapCarouselWidget from "./map-carousel-widget";
import MapInfoWidget from "./map-info-widget";
import PlayersWidget from "./players-widget";
import RankingsWidget from "./rankings-widget";
import ScoresWidget from "./scores-widget";
import type { WidgetProps } from "./types";

export interface WidgetDefinition {
  label: string;
  description: string;
  icon: Icon;
  defaultSize: { w: number; h: number };
  minSize: { w: number; h: number };
  Component: ComponentType<WidgetProps>;
}

export const widgetRegistry: Record<DashboardWidgetType, WidgetDefinition> = {
  "map-carousel": {
    label: "Map carousel",
    description: "The map rotation, with the running map highlighted.",
    icon: IconMap2,
    defaultSize: { w: 6, h: 8 },
    minSize: { w: 3, h: 6 },
    Component: MapCarouselWidget,
  },
  players: {
    label: "Players",
    description: "Connected players and the state of the active round.",
    icon: IconUsers,
    defaultSize: { w: 3, h: 9 },
    minSize: { w: 2, h: 4 },
    Component: PlayersWidget,
  },
  rankings: {
    label: "Live ranking",
    description: "Current ranking of the players in the match.",
    icon: IconTrophy,
    defaultSize: { w: 4, h: 10 },
    minSize: { w: 3, h: 4 },
    Component: RankingsWidget,
  },
  scores: {
    label: "Match scores",
    description: "Match settings and scores for the running game mode.",
    icon: IconAdjustmentsHorizontal,
    defaultSize: { w: 5, h: 10 },
    minSize: { w: 3, h: 4 },
    Component: ScoresWidget,
  },
  "map-info": {
    label: "Map info",
    description: "The running map, its author and medal times.",
    icon: IconInfoCircle,
    defaultSize: { w: 3, h: 9 },
    minSize: { w: 2, h: 5 },
    Component: MapInfoWidget,
  },
  chat: {
    label: "Chat",
    description: "Live chat of the server, with a box to send messages.",
    icon: IconMessages,
    defaultSize: { w: 4, h: 9 },
    minSize: { w: 2, h: 5 },
    Component: ChatWidget,
  },
};
