"use client";

import { ModalContent } from "@/components/modals/modal";
import { ChatMessageText } from "@/components/players/chat-message-text";
import { PlayerProfileLink } from "@/components/players/player-profile-link";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePlayerChat } from "@/hooks/use-player-chat";
import { parseTmTags } from "@/lib/tmtags";
import type { PlayerInfo } from "@tmcontrolpanel/shared";
import { DefaultModalProps } from "../default-props";

export default function PlayerChatModal({
  serverId = "",
  data,
}: DefaultModalProps<PlayerInfo>) {
  const query = usePlayerChat(serverId, data?.login ?? "", !!data);

  if (!data) return null;

  return (
    <ModalContent>
      <DialogHeader className="pr-6">
        <DialogTitle>
          Chat of{" "}
          <span
            dangerouslySetInnerHTML={{ __html: parseTmTags(data.nickName) }}
          />
        </DialogTitle>
      </DialogHeader>

      <PlayerProfileLink login={data.login} className="self-start underline">
        View profile
      </PlayerProfileLink>

      {query.isPending ? (
        <p className="text-muted-foreground">Loading...</p>
      ) : query.isError ? (
        <p role="alert" className="text-destructive">
          Failed to load chat: {query.error.message}
        </p>
      ) : query.data.length === 0 ? (
        <p className="text-muted-foreground">
          No messages stored. Chat is only stored when Chat Log is turned on in
          the server settings.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {query.data.map((entry) => (
            <li key={entry.id} className="flex flex-col">
              <time
                dateTime={entry.createdAt.toISOString()}
                className="text-muted-foreground"
              >
                {entry.createdAt.toLocaleDateString()}{" "}
                {entry.createdAt.toLocaleTimeString()}
              </time>
              <ChatMessageText entry={entry} />
            </li>
          ))}
        </ul>
      )}
    </ModalContent>
  );
}
