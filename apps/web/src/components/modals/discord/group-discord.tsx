"use client";

import { GroupDiscord } from "@/components/discord/discord-panel";
import { ModalContent } from "@/components/modals/modal";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DefaultModalProps } from "../default-props";

export default function GroupDiscordModal({
  data: group,
}: DefaultModalProps<{ id: string; name: string }>) {
  if (!group) return null;

  return (
    <ModalContent className="sm:max-w-3xl">
      <DialogHeader className="pr-6">
        <DialogTitle>Discord for {group.name}</DialogTitle>
      </DialogHeader>
      <p className="text-sm text-muted-foreground">
        Discord servers connected to the bot that can act on this group.
      </p>
      <div className="min-w-0">
        <GroupDiscord groupId={group.id} />
      </div>
    </ModalContent>
  );
}
