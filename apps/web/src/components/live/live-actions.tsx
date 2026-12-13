"use client";
import { pauseMatch, triggerModeScriptEventArray } from "@/actions/gbx/game";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import {
  IconChevronRight,
  IconChevronsRight,
  IconPlayerPause,
  IconPlayerPlay,
} from "@tabler/icons-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Separator } from "../ui/separator";

interface LiveActionsProps {
  serverId: string;
  pauseAvailable: boolean;
  isPaused: boolean;
  isWarmUp: boolean;
  // Collapse buttons by the nearest @container instead of the viewport
  responsive?: boolean;
}

export default function LiveActions({
  serverId,
  pauseAvailable,
  isPaused,
  isWarmUp,
  responsive = false,
}: LiveActionsProps) {
  const handlePause = async () => {
    try {
      const { error } = await pauseMatch(serverId, !isPaused);
      if (error) {
        throw new ServerError(error, "PauseMatchError");
      }

      toast.success(`Game successfully ${isPaused ? "resumed" : "paused"}`);
    } catch (error) {
      toast.error(`Error while ${isPaused ? "resuming" : "pausing"} the game`, {
        description: getErrorMessage(error),
      });
    }
  };

  const handleEndWarmUpRound = async () => {
    try {
      const { error } = await triggerModeScriptEventArray(
        serverId,
        "Trackmania.WarmUp.ForceStopRound",
        [],
      );
      if (error) {
        throw new ServerError(error, "EndWarmUpRoundError");
      }

      toast.success("Warmup round successfully ended");
    } catch (error) {
      toast.error("Error while ending the warmup round", {
        description: getErrorMessage(error),
      });
    }
  };

  const handleEndWarmUp = async () => {
    try {
      const { error } = await triggerModeScriptEventArray(
        serverId,
        "Trackmania.WarmUp.ForceStop",
        [],
      );
      if (error) {
        throw new ServerError(error, "EndWarmUpError");
      }

      toast.success("Warmup successfully ended");
    } catch (error) {
      toast.error("Error while ending the warmup", {
        description: getErrorMessage(error),
      });
    }
  };

  if (!pauseAvailable && !isWarmUp) {
    return null;
  }

  return (
    <>
      <Separator />
      <div className="flex gap-2 flex-wrap">
        {pauseAvailable && (
          <Button
            variant={"outline"}
            collapse={responsive ? "@xs" : "sm"}
            aria-label={isPaused ? "Resume" : "Pause"}
            onClick={handlePause}
          >
            {isPaused ? <IconPlayerPlay /> : <IconPlayerPause />}
            {isPaused ? "Resume" : "Pause"}
          </Button>
        )}

        {isWarmUp && (
          <Button
            variant={"outline"}
            collapse={responsive ? "@sm" : undefined}
            aria-label="End warmup round"
            onClick={handleEndWarmUpRound}
          >
            <IconChevronRight />
            End Warmup Round
          </Button>
        )}

        {isWarmUp && (
          <Button
            variant={"outline"}
            collapse={responsive ? "@sm" : undefined}
            aria-label="End warmup"
            onClick={handleEndWarmUp}
          >
            <IconChevronsRight />
            End Warmup
          </Button>
        )}
      </div>
    </>
  );
}
