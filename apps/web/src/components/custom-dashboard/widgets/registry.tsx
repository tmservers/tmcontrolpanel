import type { DashboardWidgetType } from "@/lib/custom-dashboards";
import type { ComponentType } from "react";
import AccessListsWidget from "./access-lists-widget";
import ChatLogWidget from "./chat-log-widget";
import ChatWidget from "./chat-widget";
import JukeboxWidget from "./jukebox-widget";
import MapCarouselWidget from "./map-carousel-widget";
import MapInfoWidget from "./map-info-widget";
import MatchSettingsWidget from "./match-settings-widget";
import { type WidgetMeta, widgetMeta } from "./meta";
import PlayerListWidget from "./player-list-widget";
import PlayersWidget from "./players-widget";
import RankingsWidget from "./rankings-widget";
import RecentMatchesWidget from "./recent-matches-widget";
import ScoresWidget from "./scores-widget";
import ServerStatusWidget from "./server-status-widget";
import TeamScoresWidget from "./team-scores-widget";
import type { WidgetProps } from "./types";
import WatchdogWidget from "./watchdog-widget";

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
  "access-lists": AccessListsWidget,
  "chat-log": ChatLogWidget,
  jukebox: JukeboxWidget,
  "match-settings": MatchSettingsWidget,
  "player-list": PlayerListWidget,
  "recent-matches": RecentMatchesWidget,
  "server-status": ServerStatusWidget,
  "team-scores": TeamScoresWidget,
  watchdog: WatchdogWidget,
};

export const widgetRegistry = Object.fromEntries(
  Object.entries(widgetMeta).map(([type, meta]) => [
    type,
    { ...meta, Component: components[type as DashboardWidgetType] },
  ]),
) as Record<DashboardWidgetType, WidgetDefinition>;
