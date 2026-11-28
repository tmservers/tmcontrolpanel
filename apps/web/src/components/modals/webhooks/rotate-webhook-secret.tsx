"use client";

import { rotateWebhookSecret } from "@/actions/database/webhooks";
import { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import {
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import WebhookSecret from "@/components/webhooks/webhook-secret";
import { getErrorMessage } from "@/lib/utils";
import type { WebhookRow } from "@/services/database/webhooks";
import { ServerError } from "@/types/responses";
import { IconCancel, IconRefresh } from "@tabler/icons-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { DefaultModalProps } from "../default-props";

export default function RotateWebhookSecretModal({
  closeModal,
  onSubmit,
  data: webhook,
}: DefaultModalProps<WebhookRow>) {
  const [isPending, startTransition] = useTransition();
  const [secret, setSecret] = useState<string | null>(null);

  if (!webhook) return null;

  const handleRotate = () => {
    startTransition(async () => {
      try {
        const { data, error } = await rotateWebhookSecret(webhook.id);
        if (error) throw new ServerError(error, "RotateWebhookSecretError");
        setSecret(data.secret);
        toast.success("Signing secret rotated");
        onSubmit?.();
      } catch (error) {
        toast.error("Failed to rotate secret", {
          description: getErrorMessage(error),
        });
      }
    });
  };

  return (
    <ModalContent
      className="sm:max-w-xl"
      showCloseButton={!isPending}
      onEscapeKeyDown={(event) => {
        if (isPending) event.preventDefault();
      }}
    >
      <DialogHeader className="pr-6">
        <DialogTitle>
          {secret ? "Copy the signing secret" : "Rotate signing secret"}
        </DialogTitle>
      </DialogHeader>
      {secret ? (
        <WebhookSecret secret={secret} onDone={() => closeModal?.()} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            The current secret of {webhook.name} stops working immediately. The
            receiver rejects notifications until it has the new one.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={closeModal} disabled={isPending}>
              <IconCancel />
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleRotate}
              disabled={isPending}
            >
              <IconRefresh />
              Rotate secret
            </Button>
          </DialogFooter>
        </>
      )}
    </ModalContent>
  );
}
