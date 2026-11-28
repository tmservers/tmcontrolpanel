"use client";

import { ModalContent } from "@/components/modals/modal";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import WebhookForm from "@/forms/webhooks/webhook-form";
import type { WebhookRow } from "@/services/database/webhooks";
import { DefaultModalProps } from "../default-props";

export default function EditWebhookModal({
  closeModal,
  onSubmit,
  data: webhook,
}: DefaultModalProps<WebhookRow>) {
  if (!webhook) return null;

  return (
    <ModalContent className="sm:max-w-xl">
      <DialogHeader className="pr-6">
        <DialogTitle>Edit webhook</DialogTitle>
      </DialogHeader>
      <WebhookForm
        webhook={webhook}
        callback={() => {
          onSubmit?.();
          closeModal?.();
        }}
      />
    </ModalContent>
  );
}
