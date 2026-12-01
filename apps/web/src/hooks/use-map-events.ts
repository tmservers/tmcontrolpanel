"use client";

import { openChannelSocket } from "@/lib/channel-socket";
import { logger } from "@/lib/logger";
import { createMapChannels, type MapChannelListener } from "@/lib/map-channel";
import { wsPaths } from "@tmcontrolpanel/shared";
import { useSession } from "next-auth/react";
import { useEffect, useRef } from "react";
import { fetchTicket } from "./use-websocket";

const subscribe = createMapChannels((serverId, onMessage) =>
  openChannelSocket({
    path: wsPaths.map(serverId),
    fetchTicket,
    createSocket: (url) => new WebSocket(url),
    onMessage,
    log: logger,
    meta: { type: "hook", module: "useMapEvents" },
  }),
);

// Map events (activeMap, startMap, endMap) of a server over one socket shared by every caller
export default function useMapEvents(
  serverId: string,
  onMessage: MapChannelListener,
) {
  const { status } = useSession();
  const handler = useRef(onMessage);
  useEffect(() => {
    handler.current = onMessage;
  });

  useEffect(() => {
    if (status !== "authenticated" || !serverId) return;
    return subscribe(serverId, (type, data) => handler.current(type, data));
  }, [serverId, status]);
}
