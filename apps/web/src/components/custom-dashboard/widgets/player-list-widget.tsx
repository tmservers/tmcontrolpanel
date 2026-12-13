"use client";

import PlayerList from "@/components/players/player-list";
import type { WidgetProps } from "./types";

export default function PlayerListWidget({ serverId }: WidgetProps) {
  return <PlayerList serverId={serverId} />;
}
