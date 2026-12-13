import { nextMap, restartMap } from "@/actions/gbx/game";
import { jumpToMap } from "@/actions/gbx/map";
import { Hint } from "@/components/ui/hint";
import { stripTmTags } from "@/lib/tmtags";
import { cn, getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import {
  IconBounceRight,
  IconPlayerTrackNext,
  IconPlayerTrackPrev,
  IconRotateClockwise,
} from "@tabler/icons-react";
import { Maps } from "@tmcontrolpanel/db";
import { toast } from "sonner";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { MapThumbnail } from "./map-thumbnail";

interface CarouselMapCardProps {
  map: Maps;
  index: number;
  currentIndex?: number;
  isCurrent?: boolean;
  isSwitching?: boolean;
  total: number;
  serverId: string;
  canMapActions: boolean;
  className?: string;
}

export default function CarouselMapCard({
  map,
  index,
  currentIndex = 0,
  isCurrent = false,
  isSwitching = false,
  total,
  serverId,
  canMapActions,
  className,
}: CarouselMapCardProps) {
  const onPreviousMap = async () => {
    if (!canMapActions) {
      toast.error("You do not have permission to perform this action.");
      return;
    }

    try {
      const previousIndex = index - 1 < 0 ? total - 1 : index - 1;
      const { error } = await jumpToMap(serverId, previousIndex);
      if (error) {
        throw new ServerError(error, "JumpToMapError");
      }
      toast.success("Gone back to previous map");
    } catch (error) {
      toast.error("Failed to jump to previous map", {
        description: getErrorMessage(error),
      });
    }
  };

  const onRestartMap = async () => {
    if (!canMapActions) {
      toast.error("You do not have permission to perform this action.");
      return;
    }

    try {
      const { error } = await restartMap(serverId);
      if (error) {
        throw new ServerError(error, "RestartMapError");
      }
      toast.success("Restarted map", {
        description: `Restarted ${stripTmTags(map.name)} by ${map.authorNickname}`,
      });
    } catch (error) {
      toast.error("Failed to restart map", {
        description: getErrorMessage(error),
      });
    }
  };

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

  const onJumpToMap = async () => {
    if (!canMapActions) {
      toast.error("You do not have permission to perform this action.");
      return;
    }

    try {
      const { error } = await jumpToMap(serverId, index);
      if (error) {
        throw new ServerError(error, "JumpToMapError");
      }
      toast.success("Jumped to map", {
        description: `Jumped to ${stripTmTags(map.name)} by ${map.authorNickname}`,
      });
    } catch (error) {
      toast.error("Failed to jump to map", {
        description: getErrorMessage(error),
      });
    }
  };

  return (
    <Card className={cn("@container relative flex flex-1 flex-col", className)}>
      <MapThumbnail
        name={map.name}
        authorNickname={map.authorNickname}
        thumbnailUrl={map.thumbnailUrl}
        imageClassName={cn("rounded-t-xl", !canMapActions && "rounded-b-xl")}
        barClassName={cn(!canMapActions && "rounded-b-xl")}
        loading={
          isCurrent ||
          (index > currentIndex && index <= currentIndex + 5) ||
          (currentIndex + 5 >= total && index <= (currentIndex + 5) % total)
            ? "eager"
            : "lazy"
        }
        priority={isCurrent}
      />
      {canMapActions && (
        <div className="flex flex-wrap justify-between gap-2 p-2 @xs:p-3">
          {isCurrent ? (
            <>
              <Button
                variant={"outline"}
                size="sm"
                collapse="@xs"
                aria-label="Previous map"
                onClick={onPreviousMap}
              >
                <IconPlayerTrackPrev />
                Previous
              </Button>

              <Button
                variant={"outline"}
                size="sm"
                collapse="@xs"
                aria-label="Restart map"
                onClick={onRestartMap}
              >
                <IconRotateClockwise className="rotate-180" />
                Restart
              </Button>

              <Button
                variant={"outline"}
                size="sm"
                collapse="@xs"
                aria-label="Next map"
                onClick={onNextMap}
              >
                <IconPlayerTrackNext />
                Next
              </Button>
            </>
          ) : (
            <Button
              variant={"outline"}
              size="sm"
              collapse="@xs"
              aria-label="Jump to map"
              onClick={onJumpToMap}
            >
              <IconBounceRight />
              Jump to Map
            </Button>
          )}
        </div>
      )}

      {isCurrent && (
        <Hint
          label={
            isSwitching
              ? "The server is loading the next map"
              : "The map currently being played"
          }
          side="right"
        >
          <Badge
            variant={"outline"}
            className="absolute top-2 left-2 z-10 bg-white dark:bg-black flex gap-2"
          >
            {isSwitching ? (
              <>
                <span className="bg-yellow-500 w-2 h-2 rounded-full"></span>
                Switching Maps
              </>
            ) : (
              <>
                <span className="bg-green-500 w-2 h-2 rounded-full"></span>
                Current Map
              </>
            )}
          </Badge>
        </Hint>
      )}
    </Card>
  );
}
