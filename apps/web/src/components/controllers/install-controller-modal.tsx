"use client";

import type { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import InstallControllerForm from "@/forms/controllers/install-controller-form";

export interface InstallControllerData {
  serverId: string;
  projectId: string;
  machineId: string;
  serverNumber: number;
  replacing: boolean;
}

export default function InstallControllerModal({
  closeModal,
  data,
}: DefaultModalProps<InstallControllerData>) {
  if (!data) return null;

  return (
    <ModalContent className="sm:max-w-[min(36rem,calc(100vw-2rem))]">
      <DialogHeader className="pr-6">
        <DialogTitle>
          {data.replacing
            ? "Switch or reinstall controller"
            : "Install a controller"}
        </DialogTitle>
      </DialogHeader>
      <InstallControllerForm {...data} onDone={() => closeModal?.()} />
    </ModalContent>
  );
}
