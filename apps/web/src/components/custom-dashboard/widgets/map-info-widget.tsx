"use client";

import MapInfo from "@/components/live/mapinfo";
import { useLiveServer } from "@/providers/live-servers-provider";
import type { WidgetProps } from "./types";
import { WidgetSkeleton } from "./widget-skeleton";

export default function MapInfoWidget({ serverId, canActions }: WidgetProps) {
  const { liveInfo, mapInfo } = useLiveServer(serverId);
  if (!liveInfo) return <WidgetSkeleton label="Loading map info" />;

  return (
    <MapInfo
      serverId={serverId}
      map={mapInfo?.map}
      mode={mapInfo?.mode}
      pauseAvailable={liveInfo.pauseAvailable}
      isPaused={liveInfo.isPaused}
      isWarmUp={liveInfo.isWarmUp}
      canActions={canActions}
      className="h-full"
      responsive
    />
  );
}
