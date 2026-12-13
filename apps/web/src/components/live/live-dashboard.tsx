"use client";
import { Skeleton } from "@/components/ui/skeleton";
import { useLivePlayers } from "@/hooks/use-live-players";
import useWebSocket from "@/hooks/use-websocket";
import { applyLiveMessage, initialLiveServerState } from "@/lib/live-state";
import { hasPermissionSync } from "@/lib/utils";
import { routePermissions } from "@/routes";
import { SPlayerInfo, wsPaths } from "@tmcontrolpanel/shared";
import { useSession } from "next-auth/react";
import { useCallback, useState } from "react";
import { Card } from "../ui/card";
import KnockoutScores from "./knockout-scores";
import LiveChat from "./live-chat";
import LiveRound from "./live-round";
import MapInfo from "./mapinfo";
import MatchSettings from "./match-settings";
import Rankings from "./rankings";
import RoundScores from "./round-scores";
import TeamScores from "./team-scores";
import TimeAttackScores from "./time-attack-scores";

export default function LiveDashboard({
  serverId,
  serverPlayerInfo,
  chatHistory,
}: {
  serverId: string;
  serverPlayerInfo?: SPlayerInfo;
  chatHistory: string[];
}) {
  const { data: session } = useSession();

  const [{ liveInfo, mapInfo, chatMessages }, setLiveState] = useState(() =>
    initialLiveServerState(
      chatHistory.map((message) => ({
        PlayerUid: 0,
        Login: serverPlayerInfo?.Login || "",
        Text: message,
        IsRegistredCmd: false,
        Options: 0,
        Name: "",
      })),
    ),
  );

  const canActions = hasPermissionSync(
    session,
    routePermissions.servers.live.actions,
    serverId,
  );

  const handleMessage = useCallback((type: string, data: unknown) => {
    setLiveState((prev) => applyLiveMessage(prev, type, data));
  }, []);

  useWebSocket({
    path: wsPaths.live(serverId),
    onMessage: handleMessage,
  });

  const playerList = useLivePlayers(serverId, liveInfo?.players);

  if (!liveInfo) {
    return <LiveDashboardSkeleton />;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid w-full gap-4 grid-cols-1 min-[1200px]:grid-cols-2 min-[1528px]:grid-cols-[auto_1fr_auto]">
        <LiveRound
          activeRound={liveInfo.activeRound}
          playerList={playerList}
          isWarmUp={liveInfo.isWarmUp}
          warmUpRound={liveInfo.warmUpRound}
          warmUpTotalRounds={liveInfo.warmUpTotalRounds}
          isPaused={liveInfo.isPaused}
        />

        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-2 p-2 sm:p-4 flex-1">
            {!["timeattack"].includes(liveInfo.type) && (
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
            {["timeattack"].includes(liveInfo.type) && (
              <TimeAttackScores liveInfo={liveInfo} />
            )}
            {["knockout"].includes(liveInfo.type) && (
              <KnockoutScores liveInfo={liveInfo} />
            )}
          </Card>
        </div>

        <div className="flex flex-col min-[1200px]:flex-row min-[1528px]:flex-col gap-4">
          <MapInfo
            serverId={serverId}
            map={mapInfo?.map}
            mode={mapInfo?.mode}
            pauseAvailable={liveInfo.pauseAvailable}
            isPaused={liveInfo.isPaused}
            isWarmUp={liveInfo.isWarmUp}
            canActions={canActions}
          />
          <Rankings
            serverId={serverId}
            players={liveInfo.players}
            teams={liveInfo.teams}
            type={liveInfo.type}
            canActions={canActions}
          />
        </div>
      </div>

      <div>
        <LiveChat
          chatMessages={chatMessages}
          serverId={serverId}
          serverPlayerInfo={serverPlayerInfo}
          canSendMessage={canActions}
        />
      </div>
    </div>
  );
}

// Same three-column grid as the dashboard, shown until the live socket sends its first state
function LiveDashboardSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="grid w-full gap-4 grid-cols-1 min-[1200px]:grid-cols-2 min-[1528px]:grid-cols-[auto_1fr_auto]"
    >
      <span className="sr-only">Loading live match</span>
      <Skeleton className="h-64 min-[1528px]:w-72" />
      <Skeleton className="h-96" />
      <div className="flex flex-col min-[1200px]:flex-row min-[1528px]:flex-col gap-4">
        <Skeleton className="h-48 flex-1 min-[1528px]:w-80" />
        <Skeleton className="h-64 flex-1 min-[1528px]:w-80" />
      </div>
    </div>
  );
}
