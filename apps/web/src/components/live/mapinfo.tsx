"use client";

import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { getMapByUid } from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { cn, formatTime } from "@/lib/utils";
import { IconPhoto, IconScript, IconStopwatch } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { MapThumbnail } from "../maps/map-thumbnail";
import { Card } from "../ui/card";
import LiveActions from "./live-actions";

interface MapInfoProps {
  serverId: string;
  map?: string;
  mode?: string;
  pauseAvailable: boolean;
  isPaused: boolean;
  isWarmUp: boolean;
  canActions: boolean;
  className?: string;
  // Size by the card's own width (dashboard widget); the live page column sizes to content
  responsive?: boolean;
}

export default function MapInfo({
  serverId,
  map,
  mode,
  pauseAvailable,
  isPaused,
  isWarmUp,
  canActions,
  className,
  responsive = false,
}: MapInfoProps) {
  const query = useQuery({
    queryKey: queryKeys.map(map ?? ""),
    queryFn: () => unwrap(getMapByUid(map!), "GetMapByUidError"),
    enabled: !!map,
    // A map's data doesn't change while it is being played
    staleTime: 5 * 60 * 1000,
  });
  useQueryErrorToast(query.error, "Error fetching map info");
  const mapInfo = query.data;

  if (!mapInfo) {
    return (
      <Card className={cn("flex flex-1 flex-col", className)}>
        <div
          className={cn(
            "flex w-full items-center justify-center rounded-t-xl",
            responsive ? "h-32 @xs:h-40" : "h-40",
          )}
        >
          <IconPhoto className="text-gray-500" size={48} />
        </div>
      </Card>
    );
  }

  return (
    <Card
      className={cn(
        "h-min",
        // Size container so the layout can follow both width and height (map-row variant)
        responsive && "overflow-auto [container:map-info/size]",
        className,
      )}
    >
      <div
        className={cn("flex h-full flex-col", responsive && "map-row:flex-row")}
      >
        <MapThumbnail
          name={mapInfo.name}
          authorNickname={mapInfo.authorNickname}
          thumbnailUrl={mapInfo.thumbnailUrl}
          responsive={responsive}
          fill={responsive}
          className={cn(
            responsive && "min-h-32 flex-1 map-row:w-1/2 map-row:flex-none",
          )}
          imageClassName={cn(
            "rounded-t-xl",
            responsive && "map-row:rounded-tr-none map-row:rounded-l-xl",
          )}
          barClassName={cn(responsive && "map-row:rounded-bl-xl")}
        />
        <div
          className={cn(
            "flex min-w-0 flex-col gap-2",
            responsive ? "flex-none p-2 map-row:flex-1 @xs:p-3" : "flex-1 p-3",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex shrink-0 items-center gap-2 text-sm font-bold">
              <IconScript size={20} /> Mode:
            </span>
            <span className="truncate text-sm" title={mode}>
              {mode}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="flex shrink-0 items-center gap-2 text-sm font-bold">
              <IconStopwatch size={20} /> Author Time:
            </span>
            <span className="text-sm">{formatTime(mapInfo.authorTime)}</span>
          </div>

          {canActions && (
            <LiveActions
              serverId={serverId}
              pauseAvailable={pauseAvailable}
              isPaused={isPaused}
              isWarmUp={isWarmUp}
              responsive={responsive}
            />
          )}
        </div>
      </div>
    </Card>
  );
}
