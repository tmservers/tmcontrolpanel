"use client";

import LiveChat from "@/components/live/live-chat";
import {
  useChatHistory,
  useServerPlayerInfo,
} from "@/hooks/use-server-live-reads";
import { useLiveServer } from "@/providers/live-servers-provider";
import type { DetailedPlayerChat } from "@tmcontrolpanel/shared";
import { useMemo } from "react";
import type { WidgetProps } from "./types";
import { WidgetSkeleton } from "./widget-skeleton";

export default function ChatWidget({ serverId, canActions }: WidgetProps) {
  const { liveInfo, chatMessages } = useLiveServer(serverId);
  const history = useChatHistory(serverId);
  const playerInfo = useServerPlayerInfo(serverId);
  const serverPlayerInfo = playerInfo.data;

  // Live messages are newest first; history arrives oldest first, as on the live page
  const messages = useMemo<DetailedPlayerChat[]>(
    () => [
      ...chatMessages,
      ...[...(history.data ?? [])].reverse().map((message) => ({
        PlayerUid: 0,
        Login: serverPlayerInfo?.Login || "",
        Text: message,
        IsRegistredCmd: false,
        Options: 0,
        Name: "",
      })),
    ],
    [chatMessages, history.data, serverPlayerInfo?.Login],
  );

  if (!liveInfo && history.isPending) {
    return <WidgetSkeleton label="Loading chat" />;
  }

  return (
    <LiveChat
      serverId={serverId}
      serverPlayerInfo={serverPlayerInfo}
      chatMessages={messages}
      canSendMessage={canActions}
      className="h-full"
      cardClassName="min-h-0 max-h-none flex-1"
    />
  );
}
