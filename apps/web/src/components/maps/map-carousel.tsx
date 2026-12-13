"use client";

import { nextMap } from "@/actions/gbx/game";
import useMapEvents from "@/hooks/use-map-events";
import { cn, getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { routePermissions } from "@/routes";
import { ServerError } from "@/types/responses";
import {
  IconArrowForwardUp,
  IconLock,
  IconLockOpen,
  IconPlayerTrackNext,
} from "@tabler/icons-react";
import { Maps } from "@tmcontrolpanel/db";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "../ui/carousel";
import CarouselMapCard from "./carousel-map-card";

interface MapCarouselProps {
  serverId: string;
  maps: Maps[];
  loop?: boolean;
  startIndex?: number;
  className?: string;
}

export default function MapCarousel({
  serverId,
  maps,
  loop = false,
  startIndex = 0,
  className,
}: MapCarouselProps) {
  const { data: session } = useSession();
  const [api, setApi] = useState<CarouselApi>();
  const [currentIndex, setCurrentIndex] = useState<number>(startIndex);
  const [follow, setFollow] = useState<boolean>(true);
  const [isSwitching, setIsSwitching] = useState<boolean>(false);

  const canMapActions = hasPermissionSync(
    session,
    routePermissions.servers.game.mapActions,
    serverId,
  );

  const followRef = useRef(follow);
  const apiRef = useRef(api);

  // Keep refs in sync with state
  useEffect(() => {
    followRef.current = follow;
  }, [follow]);

  useEffect(() => {
    apiRef.current = api;
  }, [api]);

  const handleMessage = useCallback((type: string, data: any) => {
    switch (type) {
      case "activeMap":
        const index = maps.findIndex((m) => m.uid === data);
        if (index !== -1) {
          setCurrentIndex(index);
          if (followRef.current && apiRef.current) {
            apiRef.current.scrollTo(index);
          }
        }
        break;
      case "endMap":
        setIsSwitching(true);
        break;
      case "startMap":
        const newIndex = maps.findIndex((m) => m.uid === data.mapUid);
        if (newIndex !== -1) {
          setCurrentIndex(newIndex);
          if (followRef.current && apiRef.current) {
            apiRef.current.scrollTo(newIndex);
          }
        }
        setIsSwitching(false);
        break;
    }
  }, []);

  useMapEvents(serverId, handleMessage);

  const onNextMap = async () => {
    if (!canMapActions) {
      toast.error("You do not have permission to perform this action.");
      return;
    }

    try {
      const { error } = await nextMap(serverId);
      if (error) {
        throw new ServerError(error, "NextMapError");
      }
      toast.success("Skipped to next map");
    } catch (error) {
      toast.error("Failed to skip to next map", {
        description: getErrorMessage(error),
      });
    }
  };

  return (
    <div className="@container flex flex-col gap-2">
      <Carousel
        setApi={setApi}
        opts={{
          loop,
          startIndex,
          align: "center",
        }}
        className={cn(
          "px-10 @sm:px-12 md:max-w-[calc(100vw-340px)]",
          className,
        )}
      >
        <CarouselContent>
          {maps.map((map, index) => (
            <CarouselItem
              key={index}
              className="m-auto @2xl:basis-1/2 @5xl:basis-1/3"
            >
              <CarouselMapCard
                serverId={serverId}
                canMapActions={canMapActions}
                map={map}
                index={index}
                currentIndex={currentIndex}
                isCurrent={index === currentIndex}
                isSwitching={isSwitching}
                total={maps.length}
              />
            </CarouselItem>
          ))}
        </CarouselContent>
        {/* Sit inside the px-12 gutter instead of outside the carousel */}
        <CarouselPrevious className="left-1 @sm:left-3" />
        <CarouselNext className="right-1 @sm:right-3" />
      </Carousel>

      <div className="flex flex-wrap items-center justify-center gap-2 @sm:gap-6">
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            collapse="@sm"
            className="group relative"
            aria-label={follow ? "Following current map" : "Not following"}
            onClick={() => setFollow(!follow)}
          >
            {follow ? <IconLock size={16} /> : <IconLockOpen size={16} />}
            <span>{follow ? "Following" : "Not Following"}</span>
          </Button>

          <Button
            variant="outline"
            collapse="@sm"
            aria-label="Jump to current map"
            onClick={() => api?.scrollTo(currentIndex)}
          >
            <IconArrowForwardUp size={16} />
            <span>Jump to current</span>
          </Button>
        </div>

        {currentIndex === -1 && canMapActions && (
          <Button
            variant="outline"
            collapse="@sm"
            aria-label="Next map"
            onClick={onNextMap}
            disabled={!canMapActions}
          >
            <IconPlayerTrackNext />
            Next
          </Button>
        )}
      </div>
    </div>
  );
}
