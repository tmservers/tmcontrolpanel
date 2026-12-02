"use client";

import { restoreServerSnapshot } from "@/actions/database/snapshots";
import type { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getErrorMessage } from "@/lib/utils";
import type { ServerSnapshotSummary } from "@/services/database/snapshots";
import { ServerError } from "@/types/responses";
import { IconCancel, IconRestore } from "@tabler/icons-react";
import {
  SNAPSHOT_SECTIONS,
  type SnapshotSection,
} from "@tmcontrolpanel/shared";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SectionPicker, WarningList } from "./snapshot-sections";

export default function RestoreSnapshotModal({
  closeModal,
  onSubmit,
  serverId,
  data: snapshot,
}: DefaultModalProps<ServerSnapshotSummary>) {
  const [sections, setSections] = useState<SnapshotSection[]>([
    ...SNAPSHOT_SECTIONS,
  ]);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!snapshot || !serverId) return null;

  const handleRestore = () => {
    startTransition(async () => {
      try {
        const { data, error } = await restoreServerSnapshot(
          serverId,
          snapshot.id,
          sections,
        );
        if (error) throw new ServerError(error, "RestoreServerSnapshotError");
        toast.success("Snapshot restored");
        onSubmit?.();
        if (data.warnings.length > 0) setWarnings(data.warnings);
        else closeModal?.();
      } catch (error) {
        toast.error("Failed to restore snapshot", {
          description: getErrorMessage(error),
        });
      }
    });
  };

  return (
    <ModalContent
      aria-describedby="restore-snapshot-description"
      showCloseButton={!isPending}
      onEscapeKeyDown={(event) => {
        if (isPending) event.preventDefault();
      }}
    >
      <DialogHeader className="pr-6">
        <DialogTitle>Restore snapshot</DialogTitle>
        <DialogDescription id="restore-snapshot-description">
          Applies the chosen parts of &quot;{snapshot.name}&quot; to this
          server.
        </DialogDescription>
      </DialogHeader>
      {warnings ? (
        <>
          <WarningList warnings={warnings} />
          <DialogFooter>
            <Button onClick={closeModal}>Close</Button>
          </DialogFooter>
        </>
      ) : (
        <>
          <SectionPicker
            idPrefix="restore"
            sections={sections}
            onChange={setSections}
            disabled={isPending}
          />
          <p className="text-sm text-muted-foreground">
            The current setup is snapshotted first. Plugins that are not in the
            snapshot get disabled.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={closeModal} disabled={isPending}>
              <IconCancel />
              Cancel
            </Button>
            <Button
              onClick={handleRestore}
              disabled={isPending || sections.length === 0}
            >
              <IconRestore />
              {isPending ? "Restoring..." : "Restore"}
            </Button>
          </DialogFooter>
        </>
      )}
    </ModalContent>
  );
}
