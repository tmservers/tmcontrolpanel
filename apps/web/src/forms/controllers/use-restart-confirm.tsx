"use client";

import ConfirmModal from "@/components/modals/confirm-modal";
import { useState } from "react";

// Asks before a save that restarts a running controller; other saves go straight through
export function useRestartConfirm(willRestart: boolean, save: () => void) {
  const [details, setDetails] = useState<string | null>(null);

  return {
    request: (changes = "") => (willRestart ? setDetails(changes) : save()),
    modal: (
      <ConfirmModal
        isOpen={details !== null}
        onClose={() => setDetails(null)}
        onConfirm={save}
        title="Save and restart controller"
        description={`${details ? `${details} ` : ""}The controller restarts to apply this. Players lose its commands and widgets until it is back.`}
        confirmText="Save and restart"
        cancelText="Cancel"
        variant="default"
      />
    ),
  };
}
