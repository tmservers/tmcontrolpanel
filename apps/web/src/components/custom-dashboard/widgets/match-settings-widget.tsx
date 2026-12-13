"use client";

import MatchSettings from "@/components/live/match-settings";
import { Card } from "@/components/ui/card";
import { useLiveServer } from "@/providers/live-servers-provider";
import { IconInfoCircle } from "@tabler/icons-react";
import type { WidgetProps } from "./types";
import { WidgetSkeleton } from "./widget-skeleton";

export default function MatchSettingsWidget({ serverId }: WidgetProps) {
  const { liveInfo } = useLiveServer(serverId);
  if (!liveInfo) return <WidgetSkeleton label="Loading match settings" />;

  if (liveInfo.type === "timeattack" || liveInfo.type === "") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 p-2 text-center text-muted-foreground">
        <IconInfoCircle className="size-6" />
        <p className="text-sm">
          {liveInfo.type === ""
            ? "Waiting for the game mode."
            : "Match settings don't apply to Time Attack."}
        </p>
      </div>
    );
  }

  return (
    <Card className="p-2 sm:p-4">
      <MatchSettings
        pointsLimit={liveInfo.pointsLimit}
        roundsLimit={liveInfo.roundsLimit}
        mapLimit={liveInfo.mapLimit}
        nbWinners={liveInfo.nbWinners}
        serverId={serverId}
        teams={liveInfo.teams}
        type={liveInfo.type}
      />
    </Card>
  );
}
