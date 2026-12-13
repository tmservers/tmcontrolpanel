"use client";

import Rankings from "@/components/live/rankings";
import { useLiveServer } from "@/providers/live-servers-provider";
import type { WidgetProps } from "./types";
import { WidgetSkeleton } from "./widget-skeleton";

export default function RankingsWidget({ serverId, canActions }: WidgetProps) {
  const { liveInfo } = useLiveServer(serverId);
  if (!liveInfo) return <WidgetSkeleton label="Loading rankings" />;

  return (
    <Rankings
      serverId={serverId}
      players={liveInfo.players}
      teams={liveInfo.teams}
      type={liveInfo.type}
      canActions={canActions}
    />
  );
}
