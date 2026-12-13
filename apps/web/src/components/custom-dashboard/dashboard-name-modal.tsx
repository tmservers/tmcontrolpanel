"use client";

import { ModalContent } from "@/components/modals/modal";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import DashboardNameForm from "@/forms/dashboards/dashboard-name-form";

export default function DashboardNameModal({
  closeModal,
  title,
  initialName,
  submitLabel,
  errorTitle,
  onSubmit,
}: {
  closeModal?: () => void;
  title: string;
  initialName?: string;
  submitLabel: string;
  errorTitle: string;
  onSubmit: (name: string) => Promise<void>;
}) {
  return (
    <ModalContent>
      <DialogHeader className="pr-6">
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <DashboardNameForm
        initialName={initialName}
        submitLabel={submitLabel}
        errorTitle={errorTitle}
        onSubmit={onSubmit}
        callback={() => closeModal?.()}
      />
    </ModalContent>
  );
}
