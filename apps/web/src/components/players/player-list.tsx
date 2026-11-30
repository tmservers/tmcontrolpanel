"use client";

import { createColumns } from "@/app/(panel)/server/[id]/players/players-columns";
import useWebSocket from "@/hooks/use-websocket";
import { PlayerInfo, wsPaths } from "@tmcontrolpanel/shared";
import { useCallback, useState } from "react";
import Modal from "../modals/modal";
import PlayerChatModal from "../modals/players/player-chat-modal";
import { DataTable } from "../table/data-table";

interface PlayerListProps {
  serverId: string;
}

export default function PlayerList({ serverId }: PlayerListProps) {
  const [playerList, setPlayerList] = useState<PlayerInfo[]>([]);

  const handleMessage = useCallback((type: string, data: any) => {
    switch (type) {
      case "playerList":
        setPlayerList(data);
        break;
      case "playerInfo":
        setPlayerList((prev) =>
          prev.map((player) =>
            player.login === data.login ? { ...player, ...data } : player,
          ),
        );
        break;
      case "playerConnect":
        setPlayerList((prev) => [...prev, data]);
        break;
      case "playerDisconnect":
        setPlayerList((prev) =>
          prev.filter((player) => player.login !== data.login),
        );
        break;
    }
  }, []);

  useWebSocket({
    path: wsPaths.players(serverId),
    onMessage: handleMessage,
  });

  // Held here so live player updates don't close or retarget the chat modal
  const [chatPlayer, setChatPlayer] = useState<PlayerInfo | null>(null);

  const columns = createColumns(serverId, setChatPlayer);

  return (
    <>
      <DataTable columns={columns} data={playerList} pagination />
      <Modal
        isOpen={!!chatPlayer}
        setIsOpen={(open) => {
          if (!open) setChatPlayer(null);
        }}
        onClose={() => setChatPlayer(null)}
      >
        {chatPlayer && (
          <PlayerChatModal serverId={serverId} data={chatPlayer} />
        )}
      </Modal>
    </>
  );
}
