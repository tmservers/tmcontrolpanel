import MapCarousel from "@/components/maps/map-carousel";
import ServerUnavailable from "@/components/servers/server-unavailable";
import { PageHeader } from "@/components/shell/page-header";
import FormElementSkeleton from "@/components/skeletons/form-element";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import MatchSettingsForm from "@/forms/server/game/match-settings-form";
import ModeScriptSettingsCard from "@/forms/server/game/mode-script-settings-card";
import PlaylistForm from "@/forms/server/game/playlist-form";
import ScriptNameForm from "@/forms/server/game/script-name-form";
import ShowOpponentsForm from "@/forms/server/game/show-opponents-form";
import { hasPermission } from "@/lib/auth";
import { routePermissions } from "@/routes";
import { getMapList } from "@/services/database/maps";
import { getMatchSettings, getScripts } from "@/services/filemanager";
import {
  getModeScriptInfo,
  getModeScriptSettings,
  getScriptName,
  getShowOpponents,
} from "@/services/gbx/game";
import { getCurrentMapIndex } from "@/services/gbx/map";
import { ModeScriptInfo } from "@/types/gbx";
import { Suspense } from "react";

const emptyModeScriptInfo: ModeScriptInfo = {
  Name: "",
  CompatibleMapTypes: "",
  Description: "",
  Version: "",
  ParamDescs: [],
  CommandDescs: [],
};

function loadGameSettings(id: string) {
  return Promise.all([
    getShowOpponents(id),
    getScriptName(id),
    getScripts(id),
    getMatchSettings(id),
  ]);
}

function loadScriptSettings(id: string) {
  return Promise.all([getModeScriptInfo(id), getModeScriptSettings(id)]);
}

export default async function ServerGamePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [canGameSettings, canScriptSettings] = await Promise.all([
    hasPermission(routePermissions.servers.game.gameSettings, id),
    hasPermission(routePermissions.servers.game.scriptSettings, id),
  ]);

  // Start the settings requests now and stream them in, so they run alongside the map list
  const gameSettings = canGameSettings ? loadGameSettings(id) : null;
  const scriptSettings = canScriptSettings ? loadScriptSettings(id) : null;

  const [{ data: mapList }, { data: currentIndex, error }] = await Promise.all([
    getMapList(id),
    getCurrentMapIndex(id),
  ]);
  if (error) {
    return <ServerUnavailable error={error} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Game"
        description="The map rotation and the mode script settings of the running match."
      />
      <Tabs defaultValue="map" className="w-full">
        <TabsList className="w-full">
          <TabsTrigger value="map">Map Rotation</TabsTrigger>
          {canScriptSettings && (
            <TabsTrigger value="script">Script Settings</TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="map" className="flex flex-col gap-6">
          <MapCarousel
            serverId={id}
            maps={mapList}
            startIndex={currentIndex}
            loop={true}
            className="w-full"
          />

          {gameSettings && (
            <Card className="p-6">
              <Suspense fallback={<GameSettingsSkeleton />}>
                <GameSettings serverId={id} data={gameSettings} />
              </Suspense>
            </Card>
          )}
        </TabsContent>
        {scriptSettings && (
          // Kept mounted so the live form keeps its state while another tab is open
          <TabsContent
            value="script"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <Suspense fallback={<ScriptSettingsSkeleton />}>
              <ScriptSettings serverId={id} data={scriptSettings} />
            </Suspense>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

async function GameSettings({
  serverId,
  data,
}: {
  serverId: string;
  data: ReturnType<typeof loadGameSettings>;
}) {
  const [showOpponentsRes, scriptNameRes, scriptsRes, matchSettingsRes] =
    await data;

  return (
    <div className="flex gap-6 flex-col xl:flex-row">
      <div className="flex flex-col gap-4 flex-1">
        <ShowOpponentsForm
          serverId={serverId}
          showOpponents={showOpponentsRes.data?.NextValue || 0}
        />
        <ScriptNameForm
          serverId={serverId}
          scriptName={scriptNameRes.data?.NextValue || ""}
          scripts={scriptsRes.data || []}
        />
      </div>
      <div className="flex flex-col gap-4 flex-1">
        <MatchSettingsForm
          serverId={serverId}
          matchSettings={matchSettingsRes.data || []}
        />
        <PlaylistForm serverId={serverId} />
      </div>
    </div>
  );
}

async function ScriptSettings({
  serverId,
  data,
}: {
  serverId: string;
  data: ReturnType<typeof loadScriptSettings>;
}) {
  const [infoRes, settingsRes] = await data;

  return (
    <ModeScriptSettingsCard
      serverId={serverId}
      initial={{
        info: infoRes.data ?? emptyModeScriptInfo,
        settings: settingsRes.data ?? {},
      }}
    />
  );
}

function GameSettingsSkeleton() {
  return (
    <div className="flex gap-6 flex-col xl:flex-row">
      <div className="flex flex-col gap-4 flex-1">
        <FormElementSkeleton />
        <FormElementSkeleton />
      </div>
      <div className="flex flex-col gap-4 flex-1">
        <FormElementSkeleton />
        <FormElementSkeleton />
      </div>
    </div>
  );
}

function ScriptSettingsSkeleton() {
  return (
    <Card className="p-6 flex flex-col gap-4">
      <FormElementSkeleton />
      <FormElementSkeleton />
      <FormElementSkeleton />
    </Card>
  );
}
