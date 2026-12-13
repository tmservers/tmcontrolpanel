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

// Labels, icons and sizes only; light enough for pages that don't render widgets
export interface WidgetMeta {
  label: string;
  description: string;
  icon: Icon;
  defaultSize: { w: number; h: number };
  minSize: { w: number; h: number };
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
    label: "Players",
    description: "Connected players and the state of the active round.",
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
};
