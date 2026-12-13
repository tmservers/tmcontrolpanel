"use client";

import KnockoutScores from "@/components/live/knockout-scores";
import MatchSettings from "@/components/live/match-settings";
import RoundScores from "@/components/live/round-scores";
import TeamScores from "@/components/live/team-scores";
import TimeAttackScores from "@/components/live/time-attack-scores";
import { Card } from "@/components/ui/card";
import { useLiveServer } from "@/providers/live-servers-provider";
import type { WidgetProps } from "./types";
import { WidgetSkeleton } from "./widget-skeleton";

export default function ScoresWidget({ serverId }: WidgetProps) {
  const { liveInfo } = useLiveServer(serverId);
  if (!liveInfo) return <WidgetSkeleton label="Loading scores" />;

  return (
    <Card className="flex flex-col gap-2 p-2 sm:p-4">
      {liveInfo.type !== "timeattack" && (
        <MatchSettings
          pointsLimit={liveInfo.pointsLimit}
          roundsLimit={liveInfo.roundsLimit}
          mapLimit={liveInfo.mapLimit}
          nbWinners={liveInfo.nbWinners}
          serverId={serverId}
          teams={liveInfo.teams}
          type={liveInfo.type}
        />
      )}
      {["teams", "tmwt", "tmwc"].includes(liveInfo.type) && (
        <TeamScores liveInfo={liveInfo} />
      )}
      {["rounds", "cup", "reversecup"].includes(liveInfo.type) && (
        <RoundScores liveInfo={liveInfo} />
      )}
      {liveInfo.type === "timeattack" && (
        <TimeAttackScores liveInfo={liveInfo} />
      )}
      {liveInfo.type === "knockout" && <KnockoutScores liveInfo={liveInfo} />}
    </Card>
  );
}
