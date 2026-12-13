"use client";

import MapCarousel from "@/components/maps/map-carousel";
import { useCurrentMapIndex, useMapList } from "@/hooks/use-server-live-reads";
import { getErrorMessage } from "@/lib/utils";
import type { WidgetProps } from "./types";
import { WidgetSkeleton } from "./widget-skeleton";

export default function MapCarouselWidget({ serverId }: WidgetProps) {
  const maps = useMapList(serverId);
  const index = useCurrentMapIndex(serverId);

  const error = maps.error ?? index.error;
  if (error) {
    return (
      <p className="p-2 text-sm text-muted-foreground">
        Could not load the map rotation: {getErrorMessage(error)}
      </p>
    );
  }
  if (!maps.data || index.data === undefined) {
    return <WidgetSkeleton label="Loading maps" />;
  }

  return (
    <MapCarousel
      serverId={serverId}
      maps={maps.data}
      startIndex={index.data}
      loop
      className="w-full md:max-w-full"
    />
  );
}
