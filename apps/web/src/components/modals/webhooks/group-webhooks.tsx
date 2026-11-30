"use client";

import { ModalContent } from "@/components/modals/modal";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GroupWebhooks } from "@/components/webhooks/webhooks-panel";
import { DefaultModalProps } from "../default-props";

export default function GroupWebhooksModal({
  data: group,
}: DefaultModalProps<{ id: string; name: string }>) {
  if (!group) return null;

  return (
    <ModalContent className="sm:max-w-5xl">
      <DialogHeader className="pr-6">
        <DialogTitle>Webhooks of {group.name}</DialogTitle>
      </DialogHeader>
      <p className="text-sm text-muted-foreground">
        A group webhook fires for every server currently in the group.
      </p>
      <div className="min-w-0">
        <GroupWebhooks groupId={group.id} />
      </div>
    </ModalContent>
  );
}
