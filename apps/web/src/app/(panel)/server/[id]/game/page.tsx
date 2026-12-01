import MapCarousel from "@/components/maps/map-carousel";
import ServerUnavailable from "@/components/servers/server-unavailable";
import { PageHeader } from "@/components/shell/page-header";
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

export default async function ServerGamePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const canGameSettings = await hasPermission(
    routePermissions.servers.game.gameSettings,
    id,
  );
  const canScriptSettings = await hasPermission(
    routePermissions.servers.game.scriptSettings,
    id,
  );

  const { data: mapList } = await getMapList(id);
  const { data: currentIndex, error } = await getCurrentMapIndex(id);
  if (error) {
    return <ServerUnavailable error={error} />;
  }

  let showOpponents = 0;
  let scriptName = "";
  let scripts: string[] = [];
  let matchSettings: string[] = [];

  if (canGameSettings) {
    const [showOpponentsRes, scriptNameRes, scriptsRes, matchSettingsRes] =
      await Promise.all([
        getShowOpponents(id),
        getScriptName(id),
        getScripts(id),
        getMatchSettings(id),
      ]);

    showOpponents = showOpponentsRes.data?.NextValue || 0;
    scriptName = scriptNameRes.data?.NextValue || "";
    scripts = scriptsRes.data || [];
    matchSettings = matchSettingsRes.data || [];
  }

  let modeScriptInfo: ModeScriptInfo = {
    Name: "",
    CompatibleMapTypes: "",
    Description: "",
    Version: "",
    ParamDescs: [],
    CommandDescs: [],
  };

  let modeScriptSettings: {
    [key: string]: string | number | boolean;
  } = {};

  if (canScriptSettings) {
    const [modeScriptInfoRes, modeScriptSettingsRes] = await Promise.all([
      getModeScriptInfo(id),
      getModeScriptSettings(id),
    ]);

    modeScriptInfo = modeScriptInfoRes.data ?? modeScriptInfo;
    modeScriptSettings = modeScriptSettingsRes.data ?? modeScriptSettings;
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

          {canGameSettings && (
            <Card className="p-6">
              <div className="flex gap-6 flex-col xl:flex-row">
                <div className="flex flex-col gap-4 flex-1">
                  <ShowOpponentsForm
                    serverId={id}
                    showOpponents={showOpponents}
                  />
                  <ScriptNameForm
                    serverId={id}
                    scriptName={scriptName}
                    scripts={scripts}
                  />
                </div>
                <div className="flex flex-col gap-4 flex-1">
                  <MatchSettingsForm
                    serverId={id}
                    matchSettings={matchSettings}
                  />
                  <PlaylistForm serverId={id} />
                </div>
              </div>
            </Card>
          )}
        </TabsContent>
        {canScriptSettings && (
          // Kept mounted so the live form keeps its state while another tab is open
          <TabsContent
            value="script"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <ModeScriptSettingsCard
              serverId={id}
              initial={{ info: modeScriptInfo, settings: modeScriptSettings }}
            />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
