"use client";

import { createServerSnapshot } from "@/actions/database/snapshots";
import FormElement from "@/components/form/form-element";
import type { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import {
  snapshotNameSchema,
  type SnapshotNameValues,
} from "@/forms/snapshots/snapshot-schema";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconCamera, IconCancel } from "@tabler/icons-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

export default function CreateSnapshotModal({
  closeModal,
  onSubmit,
  serverId,
}: DefaultModalProps) {
  const form = useForm<SnapshotNameValues>({
    resolver: zodResolver(snapshotNameSchema),
    defaultValues: { name: `Snapshot ${new Date().toLocaleString()}` },
  });
  const pending = form.formState.isSubmitting;

  async function handleSubmit(values: SnapshotNameValues) {
    if (!serverId) return;
    try {
      const { error } = await createServerSnapshot(serverId, values.name);
      if (error) throw new ServerError(error, "CreateServerSnapshotError");
      toast.success("Snapshot taken");
      onSubmit?.();
      closeModal?.();
    } catch (error) {
      toast.error("Failed to take snapshot", {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <ModalContent
      showCloseButton={!pending}
      onEscapeKeyDown={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      <DialogHeader className="pr-6">
        <DialogTitle>Take snapshot</DialogTitle>
        <DialogDescription>
          Saves the server settings, mode, map list and plugin settings.
        </DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(handleSubmit)}
          className="flex flex-col gap-4"
        >
          <FormElement name="name" label="Name" autoFocus isRequired />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={closeModal}
              disabled={pending}
            >
              <IconCancel />
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              <IconCamera />
              {pending ? "Taking..." : "Take snapshot"}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </ModalContent>
  );
}
