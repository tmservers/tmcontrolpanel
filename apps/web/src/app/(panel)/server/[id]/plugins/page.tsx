import InstalledPlugins from "@/components/plugins/installed-plugins";
import HudLayout from "@/components/servers/plugins/hud-layout";
import { PageHeader } from "@/components/shell/page-header";
import ServerThemeForm from "@/components/theme/server-theme-form";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import ChatConfigForm from "@/forms/server/plugins/chatconfig-form";
import ServerPluginsForm from "@/forms/server/plugins/server-plugins-form";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { getServerChatConfig } from "@/services/database/servers";
import { getServerTheme } from "@/services/database/themes";
import { getPluginScripts } from "@/services/filemanager";
import { getServerPlugin } from "@/services/gbx/server-plugin";
import {
  getAvailablePlugins,
  getInstalledPlugins,
  getServerPluginsContext,
} from "@/services/plugins";
import { redirect } from "next/navigation";

export default async function ServerPluginsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const canView = await hasPermission(routePermissions.servers.plugins, id);

  if (!canView) {
    redirect(routes.dashboard);
  }

  const [
    { data },
    { data: theme },
    { data: serverPlugin },
    { data: scripts },
    { data: installed },
    { data: available },
    { data: context },
  ] = await Promise.all([
    getServerChatConfig(id),
    getServerTheme(id),
    getServerPlugin(id),
    getPluginScripts(id),
    getInstalledPlugins(id),
    getAvailablePlugins(id),
    getServerPluginsContext(id),
  ]);

  return (
    <div className="flex flex-col gap-6 h-full">
      <PageHeader
        title="Plugins"
        description="Plugins installed on this server, the HUD layout and the server theme."
      />
      <Tabs defaultValue="plugins" className="w-full">
        {/* Scroll the tab bar on narrow screens instead of overflowing */}
        <div className="no-scrollbar w-full overflow-x-auto overflow-y-hidden">
          <TabsList className="w-max min-w-full">
            <TabsTrigger value="plugins">Plugins</TabsTrigger>
            <TabsTrigger value="server-plugins">Server Plugins</TabsTrigger>
            <TabsTrigger value="chat">Chat</TabsTrigger>
            <TabsTrigger value="theme">Theme</TabsTrigger>
            <TabsTrigger value="hud">HUD Layout</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="plugins" className="flex flex-col gap-6">
          <Card className="p-6">
            <InstalledPlugins
              serverId={id}
              serverName={context?.serverName ?? "this server"}
              plugins={installed ?? []}
              available={available ?? []}
              marketplaceEnabled={context?.marketplaceEnabled ?? false}
            />
          </Card>
        </TabsContent>

        <TabsContent value="server-plugins" className="flex flex-col gap-6">
          <Card className="p-6">
            <ServerPluginsForm
              serverId={id}
              defaultServerPlugin={serverPlugin}
              scripts={scripts}
            />
          </Card>
        </TabsContent>

        <TabsContent value="chat" className="flex flex-col gap-6">
          <Card className="p-6">
            <ChatConfigForm serverId={id} chatConfig={data} />
          </Card>
        </TabsContent>

        <TabsContent value="theme" className="flex flex-col gap-6">
          <Card className="p-6">
            {theme ? (
              <ServerThemeForm serverId={id} overview={theme} />
            ) : (
              <p className="text-destructive">Failed to load the theme.</p>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="hud" className="flex min-w-0 flex-col gap-6">
          <Card className="p-4 sm:p-6">
            <HudLayout serverId={id} />
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
