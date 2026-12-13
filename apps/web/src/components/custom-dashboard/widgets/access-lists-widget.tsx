"use client";

import BanlistList from "@/components/players/banlist-list";
import BlacklistList from "@/components/players/blacklist-list";
import GuestlistList from "@/components/players/guestlist-list";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { WidgetProps } from "./types";

export default function AccessListsWidget({ serverId }: WidgetProps) {
  return (
    <Tabs defaultValue="banlist" className="w-full">
      <TabsList className="w-full">
        <TabsTrigger value="banlist">Banlist</TabsTrigger>
        <TabsTrigger value="blacklist">Blacklist</TabsTrigger>
        <TabsTrigger value="guestlist">Guestlist</TabsTrigger>
      </TabsList>
      <TabsContent value="banlist" className="flex flex-col gap-2">
        <BanlistList serverId={serverId} />
      </TabsContent>
      <TabsContent value="blacklist" className="flex flex-col gap-2">
        <BlacklistList serverId={serverId} />
      </TabsContent>
      <TabsContent value="guestlist" className="flex flex-col gap-2">
        <GuestlistList serverId={serverId} />
      </TabsContent>
    </Tabs>
  );
}
