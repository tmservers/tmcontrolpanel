"use client";

import { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import Stepper from "@/components/steps/stepper";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useState } from "react";
import AccessStep from "./access-step";
import InstallStep from "./install-step";
import PreflightStep from "./preflight-step";
import ProgressStep from "./progress-step";
import RegisterMachineForm from "./register-machine-form";

export type CustomMachineStep =
  | "register"
  | "access"
  | "preflight"
  | "install"
  | "progress";

const STEPS = ["Machine", "Access", "Check", "Install"];
const STEP_INDEX: Record<CustomMachineStep, number> = {
  register: 0,
  access: 1,
  preflight: 2,
  install: 3,
  progress: 3,
};

export default function CustomMachineModal({
  data,
  closeModal,
}: DefaultModalProps<{
  projectId: string;
  // Absent when registering a new machine
  serverId?: string;
  step?: CustomMachineStep;
}>) {
  const [serverId, setServerId] = useState(data?.serverId ?? "");
  const [step, setStep] = useState<CustomMachineStep>(data?.step ?? "register");
  const [panel, setPanel] = useState<{
    panelServerId?: string;
    panelServerError?: string;
  }>({});

  if (!data) return null;
  const { projectId } = data;

  return (
    <ModalContent className="sm:max-w-[min(40rem,calc(100vw-2rem))]">
      <DialogHeader className="pr-6">
        <DialogTitle className="break-words">
          {serverId ? `Set up ${serverId}` : "Register machine"}
        </DialogTitle>
      </DialogHeader>

      <Stepper steps={STEPS} current={STEP_INDEX[step]} />

      {step === "register" && (
        <RegisterMachineForm
          projectId={projectId}
          onRegistered={({ id, keyInstalled }) => {
            setServerId(id);
            setStep(keyInstalled ? "preflight" : "access");
          }}
        />
      )}
      {step === "access" && (
        <AccessStep
          projectId={projectId}
          serverId={serverId}
          onCheck={() => setStep("preflight")}
        />
      )}
      {step === "preflight" && (
        <PreflightStep
          projectId={projectId}
          serverId={serverId}
          onShowKey={() => setStep("access")}
          onContinue={() => setStep("install")}
        />
      )}
      {step === "install" && (
        <InstallStep
          projectId={projectId}
          serverId={serverId}
          replaceServerId={panel.panelServerId}
          onBack={() => setStep("preflight")}
          onStarted={(result) => {
            setPanel(result);
            setStep("progress");
          }}
        />
      )}
      {step === "progress" && (
        <ProgressStep
          projectId={projectId}
          serverId={serverId}
          {...panel}
          onSetUp={() => setStep("preflight")}
          onRetry={() => setStep("install")}
          onClose={closeModal}
        />
      )}
    </ModalContent>
  );
}
