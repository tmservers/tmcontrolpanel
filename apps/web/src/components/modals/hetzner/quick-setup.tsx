"use client";

import { ModalContent } from "@/components/modals/modal";
import Stepper from "@/components/steps/stepper";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import AddServerForm from "@/forms/admin/cloud/quick-setup/add-server-form";
import ConnectStep from "@/forms/admin/cloud/quick-setup/connect-step";
import { ServerTarget } from "@/forms/admin/cloud/quick-setup/machine-choice";
import ServerStep from "@/forms/admin/cloud/quick-setup/server-step";
import CloudLaunchStep, {
  type LaunchedCloudServer,
} from "@/forms/admin/cloud/setup-steps/cloud/cloud-launch-step";
import { useSession } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { DefaultModalProps } from "../default-props";

const STEPS = ["Project", "Server", "Launch"];

export default function QuickSetupModal({
  data,
  closeModal,
  onSubmit,
}: DefaultModalProps<string>) {
  const { update } = useSession();
  const [projectId, setProjectId] = useState(data ?? "");
  const [target, setTarget] = useState<ServerTarget>("new");
  const [configuring, setConfiguring] = useState(false);
  const [launched, setLaunched] = useState<LaunchedCloudServer>();

  const changed = useRef(false);
  const onSubmitRef = useRef(onSubmit);
  onSubmitRef.current = onSubmit;

  // On unmount, so the close button, the X, Escape and navigating away are all covered
  useEffect(
    () => () => {
      if (changed.current) onSubmitRef.current?.();
    },
    [],
  );

  const step = launched ? 2 : configuring ? 1 : 0;

  function onLaunched(server: LaunchedCloudServer) {
    changed.current = true;
    setLaunched(server);
    // Picks up the new panel server in the session
    void update();
  }

  return (
    <ModalContent className="w-full sm:max-w-[min(36rem,calc(100%-1rem))]">
      <DialogHeader className="pr-6">
        <DialogTitle className="break-words">
          {launched ? `Launching ${launched.name}` : "Quick setup"}
        </DialogTitle>
      </DialogHeader>

      <Stepper steps={STEPS} current={step} />

      {step === 0 && (
        <ConnectStep
          fixedProjectId={data}
          initialProjectId={projectId}
          initialTarget={target}
          onContinue={(id, nextTarget, created) => {
            if (created) changed.current = true;
            setProjectId(id);
            setTarget(nextTarget);
            setConfiguring(true);
          }}
        />
      )}

      {step === 1 &&
        (target === "new" ? (
          <ServerStep
            projectId={projectId}
            onBack={() => setConfiguring(false)}
            onLaunched={onLaunched}
          />
        ) : (
          <AddServerForm
            projectId={projectId}
            machine={target}
            onBack={() => setConfiguring(false)}
            onLaunched={onLaunched}
          />
        ))}

      {launched && (
        <CloudLaunchStep
          projectId={projectId}
          server={launched}
          onClose={() => closeModal?.()}
        />
      )}
    </ModalContent>
  );
}
