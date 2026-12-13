"use client";

import ChatLogList from "@/components/players/chat-log-list";
import type { WidgetProps } from "./types";

export default function ChatLogWidget({ serverId }: WidgetProps) {
  return <ChatLogList serverId={serverId} />;
}
