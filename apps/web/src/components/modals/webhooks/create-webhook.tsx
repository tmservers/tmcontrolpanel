"use client";

import { ModalContent } from "@/components/modals/modal";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import WebhookSecret from "@/components/webhooks/webhook-secret";
import WebhookForm from "@/forms/webhooks/webhook-form";
import type { ResourceTarget } from "@/lib/api-keys/authenticate";
import { useState } from "react";
import { DefaultModalProps } from "../default-props";

export default function CreateWebhookModal({
  closeModal,
  onSubmit,
  data: target,
}: DefaultModalProps<ResourceTarget>) {
  // Shown once: the panel never sends a stored secret back
  const [secret, setSecret] = useState<string | null>(null);

  if (!target) return null;

  return (
    <ModalContent className="sm:max-w-xl">
      <DialogHeader className="pr-6">
        <DialogTitle>
          {secret ? "Copy the signing secret" : "Create webhook"}
        </DialogTitle>
      </DialogHeader>
      {secret ? (
        <WebhookSecret secret={secret} onDone={() => closeModal?.()} />
      ) : (
        <WebhookForm
          target={target}
          callback={(created) => {
            onSubmit?.();
            if (created) setSecret(created);
            else closeModal?.();
          }}
        />
      )}
    </ModalContent>
  );
}
