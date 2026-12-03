"use client";

import { deleteServerSnapshot } from "@/actions/database/snapshots";
import type { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getErrorMessage } from "@/lib/utils";
import type { ServerSnapshotSummary } from "@/services/database/snapshots";
import { ServerError } from "@/types/responses";
import { IconCancel, IconTrash } from "@tabler/icons-react";
import { useTransition } from "react";
import { toast } from "sonner";

export default function DeleteSnapshotModal({
  closeModal,
  onSubmit,
  serverId,
  data: snapshot,
}: DefaultModalProps<ServerSnapshotSummary>) {
  const [isPending, startTransition] = useTransition();

  if (!snapshot || !serverId) return null;

  const handleDelete = () => {
    startTransition(async () => {
      try {
        const { error } = await deleteServerSnapshot(serverId, snapshot.id);
        if (error) throw new ServerError(error, "DeleteServerSnapshotError");
        toast.success("Snapshot deleted");
        onSubmit?.();
        closeModal?.();
      } catch (error) {
        toast.error("Failed to delete snapshot", {
          description: getErrorMessage(error),
        });
      }
    });
  };

  return (
    <ModalContent
      aria-describedby="delete-snapshot-description"
      showCloseButton={!isPending}
      onEscapeKeyDown={(event) => {
        if (isPending) event.preventDefault();
      }}
    >
      <DialogHeader className="pr-6">
        <DialogTitle>Delete snapshot</DialogTitle>
        <DialogDescription id="delete-snapshot-description">
          &quot;{snapshot.name}&quot; is deleted. This cannot be undone.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" onClick={closeModal} disabled={isPending}>
          <IconCancel />
          Cancel
        </Button>
        <Button
          variant="destructive"
          onClick={handleDelete}
          disabled={isPending}
        >
          <IconTrash />
          Delete
        </Button>
      </DialogFooter>
    </ModalContent>
  );
}
