"use client";

import TeamScores from "@/components/live/team-scores";
import { Card } from "@/components/ui/card";
import { useLiveServer } from "@/providers/live-servers-provider";
import { IconUsersGroup } from "@tabler/icons-react";
import type { WidgetProps } from "./types";
import { WidgetSkeleton } from "./widget-skeleton";

const TEAM_MODES = ["teams", "tmwt", "tmwc"];

export default function TeamScoresWidget({ serverId }: WidgetProps) {
  const { liveInfo } = useLiveServer(serverId);
  if (!liveInfo) return <WidgetSkeleton label="Loading team scores" />;

  if (!TEAM_MODES.includes(liveInfo.type)) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 p-2 text-center text-muted-foreground">
        <IconUsersGroup className="size-6" />
        <p className="text-sm font-medium text-foreground">Not a team mode</p>
        <p className="text-xs">
          Team scores show up in Teams and TM World modes.
        </p>
      </div>
    );
  }

  return (
    <Card className="p-2 sm:p-4">
      <TeamScores liveInfo={liveInfo} />
    </Card>
  );
}
