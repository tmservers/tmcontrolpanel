import type { DashboardWidgetType } from "@/lib/custom-dashboards";
import type { ComponentType } from "react";
import ChatWidget from "./chat-widget";
import MapCarouselWidget from "./map-carousel-widget";
import MapInfoWidget from "./map-info-widget";
import { type WidgetMeta, widgetMeta } from "./meta";
import PlayersWidget from "./players-widget";
import RankingsWidget from "./rankings-widget";
import ScoresWidget from "./scores-widget";
import type { WidgetProps } from "./types";

export interface WidgetDefinition extends WidgetMeta {
  Component: ComponentType<WidgetProps>;
}

const components: Record<DashboardWidgetType, ComponentType<WidgetProps>> = {
  "map-carousel": MapCarouselWidget,
  players: PlayersWidget,
  rankings: RankingsWidget,
  scores: ScoresWidget,
  "map-info": MapInfoWidget,
  chat: ChatWidget,
};

export const widgetRegistry = Object.fromEntries(
  Object.entries(widgetMeta).map(([type, meta]) => [
    type,
    { ...meta, Component: components[type as DashboardWidgetType] },
  ]),
) as Record<DashboardWidgetType, WidgetDefinition>;
