"use client";

import { ModalContent } from "@/components/modals/modal";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import DuplicateProjectForm from "@/forms/admin/cloud/duplicate-project-form";
import type { ClientProject } from "@/services/database/cloud-projects";
import { DefaultModalProps } from "../default-props";

export default function DuplicateProjectModal({
  closeModal,
  onSubmit,
  data,
}: DefaultModalProps<ClientProject>) {
  if (!data) return null;

  const handleCallback = () => {
    onSubmit?.();
    closeModal?.();
  };

  return (
    <ModalContent>
      <DialogHeader className="pr-6">
        <DialogTitle>Duplicate {data.name}</DialogTitle>
      </DialogHeader>
      <DuplicateProjectForm project={data} callback={handleCallback} />
    </ModalContent>
  );
}
