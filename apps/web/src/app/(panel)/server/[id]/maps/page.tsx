import Jukebox from "@/components/maps/jukebox";
import ServerMaps from "@/components/maps/server-maps";
import { PageHeader } from "@/components/shell/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { hasPermission } from "@/lib/auth";
import { getLogger } from "@/lib/logger";
import { getFileManagerHealth } from "@/lib/managers/file-manager";
import { routePermissions, routes } from "@/routes";
import { getMapList } from "@/services/database/maps";
import { getJukebox } from "@/services/gbx/map";
import { getLocalMaps } from "@/services/gbx/server";
import { LocalMapInfo } from "@/types/map";
import { redirect } from "next/navigation";

export default async function ServerMapsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const log = getLogger(id);
  const meta = {
    type: "page",
    module: "server-maps",
    function: "ServerMapsPage",
  };

  const canView = await hasPermission(routePermissions.servers.maps, id);
  if (!canView) {
    redirect(routes.dashboard);
  }

  // Local maps depend on the file manager being up, so only that pair runs in sequence
  const loadLocalMaps = async (): Promise<{
    fmHealth: boolean;
    localMaps: LocalMapInfo[];
  }> => {
    let fmHealth = false;
    try {
      fmHealth = await getFileManagerHealth(id);
    } catch (error) {
      log.error({ meta, error }, "Failed to fetch file manager");
    }
    if (!fmHealth) {
      return { fmHealth, localMaps: [] };
    }

    try {
      const { data } = await getLocalMaps(id);
      return { fmHealth, localMaps: data };
    } catch (error) {
      log.error({ meta, error }, "Failed to fetch local maps");
      return { fmHealth, localMaps: [] };
    }
  };

  const [{ data: maps }, { data: jukebox }, { fmHealth, localMaps }] =
    await Promise.all([getMapList(id), getJukebox(id), loadLocalMaps()]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Maps"
        description="The maps on this server and the jukebox queue."
      />
      <Tabs defaultValue="maps" className="w-full">
        <TabsList className="w-full">
          <TabsTrigger value="maps">Server Maps</TabsTrigger>
          <TabsTrigger value="jukebox">Jukebox</TabsTrigger>
        </TabsList>
        <TabsContent value="maps" className="flex flex-col gap-6">
          <ServerMaps
            serverId={id}
            maps={maps}
            fmHealth={fmHealth}
            localMaps={localMaps}
          />
        </TabsContent>
        <TabsContent value="jukebox" className="flex flex-col gap-6">
          <p className="text-sm text-muted-foreground">
            Note: If you have a seperate server controller running on this
            server, the jukeboxes might conflict.
          </p>

          <Jukebox serverId={id} jukebox={jukebox} maps={maps} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
