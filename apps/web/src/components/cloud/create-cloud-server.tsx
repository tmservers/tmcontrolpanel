"use client";

import { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import CloudLaunchStep, {
  type LaunchedCloudServer,
} from "@/forms/admin/cloud/setup-steps/cloud/cloud-launch-step";
import CloudServerSetupForm from "@/forms/admin/cloud/setup-steps/cloud/cloud-server-setup-form";
import { useState } from "react";

export default function CreateCloudServerModal({
  closeModal,
  data,
}: DefaultModalProps<{ projectId: string }>) {
  const [launched, setLaunched] = useState<LaunchedCloudServer>();

  if (!data) return null;

  return (
    <ModalContent className="sm:max-w-[min(40rem,calc(100vw-2rem))]">
      <DialogHeader className="pr-6">
        <DialogTitle className="break-words">
          {launched ? `Setting up ${launched.name}` : "Create server"}
        </DialogTitle>
      </DialogHeader>

      {launched ? (
        <CloudLaunchStep
          projectId={data.projectId}
          server={launched}
          onClose={closeModal}
        />
      ) : (
        <CloudServerSetupForm
          projectId={data.projectId}
          onLaunched={setLaunched}
        />
      )}
    </ModalContent>
  );
}
