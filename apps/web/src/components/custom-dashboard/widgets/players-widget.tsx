"use client";

import LiveRound from "@/components/live/live-round";
import { useLivePlayers } from "@/hooks/use-live-players";
import { useLiveServer } from "@/providers/live-servers-provider";
import type { WidgetProps } from "./types";
import { WidgetSkeleton } from "./widget-skeleton";

export default function PlayersWidget({ serverId }: WidgetProps) {
  const { liveInfo } = useLiveServer(serverId);
  const playerList = useLivePlayers(serverId, liveInfo?.players);

  if (!liveInfo) return <WidgetSkeleton label="Loading players" />;

  return (
    <LiveRound
      activeRound={liveInfo.activeRound}
      playerList={playerList}
      isWarmUp={liveInfo.isWarmUp}
      warmUpRound={liveInfo.warmUpRound}
      warmUpTotalRounds={liveInfo.warmUpTotalRounds}
      isPaused={liveInfo.isPaused}
    />
  );
}
