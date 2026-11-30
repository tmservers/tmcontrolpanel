import BanlistList from "@/components/players/banlist-list";
import BlacklistList from "@/components/players/blacklist-list";
import ChatLogList from "@/components/players/chat-log-list";
import GuestlistList from "@/components/players/guestlist-list";
import PlayerList from "@/components/players/player-list";
import { PageHeader } from "@/components/shell/page-header";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { TabsContent } from "@radix-ui/react-tabs";
import { redirect } from "next/navigation";

export default async function ServerPlayersPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const canView = await hasPermission(routePermissions.servers.players, id);
  if (!canView) {
    redirect(routes.dashboard);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Players"
        description="Manage the ban list, blacklist and guest list, and read the chat."
      />
      <Tabs defaultValue="players" className="w-full">
        <TabsList className="w-full">
          <TabsTrigger value="players">Players</TabsTrigger>
          <TabsTrigger value="banlist">Banlist</TabsTrigger>
          <TabsTrigger value="blacklist">Blacklist</TabsTrigger>
          <TabsTrigger value="guestlist">Guestlist</TabsTrigger>
          <TabsTrigger value="chat">Chat</TabsTrigger>
        </TabsList>

        <TabsContent value="players" className="flex flex-col gap-2">
          <PlayerList serverId={id} />
        </TabsContent>
        <TabsContent value="banlist" className="flex flex-col gap-2">
          <BanlistList serverId={id} />
        </TabsContent>
        <TabsContent value="blacklist" className="flex flex-col gap-2">
          <BlacklistList serverId={id} />
        </TabsContent>
        <TabsContent value="guestlist" className="flex flex-col gap-2">
          <GuestlistList serverId={id} />
        </TabsContent>
        <TabsContent value="chat" className="flex flex-col gap-2">
          <ChatLogList serverId={id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
