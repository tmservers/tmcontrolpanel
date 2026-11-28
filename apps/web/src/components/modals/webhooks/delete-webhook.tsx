"use client";

import { deleteWebhook } from "@/actions/database/webhooks";
import { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getErrorMessage } from "@/lib/utils";
import type { WebhookRow } from "@/services/database/webhooks";
import { ServerError } from "@/types/responses";
import { IconCancel, IconTrash } from "@tabler/icons-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { DefaultModalProps } from "../default-props";

export default function DeleteWebhookModal({
  closeModal,
  onSubmit,
  data: webhook,
}: DefaultModalProps<WebhookRow>) {
  const [isPending, startTransition] = useTransition();

  if (!webhook) return null;

  const handleDelete = () => {
    startTransition(async () => {
      try {
        const { error } = await deleteWebhook(webhook.id);
        if (error) throw new ServerError(error, "DeleteWebhookError");
        toast.success("Webhook deleted");
        onSubmit?.();
        closeModal?.();
      } catch (error) {
        toast.error("Failed to delete webhook", {
          description: getErrorMessage(error),
        });
      }
    });
  };

  return (
    <ModalContent
      aria-describedby="delete-webhook-description"
      showCloseButton={!isPending}
      onEscapeKeyDown={(event) => {
        if (isPending) event.preventDefault();
      }}
    >
      <DialogHeader className="pr-6">
        <DialogTitle>Delete webhook</DialogTitle>
        <DialogDescription id="delete-webhook-description">
          {webhook.name} stops receiving notifications. This cannot be undone.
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
