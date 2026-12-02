"use client";

import { cloneServerSnapshot } from "@/actions/database/snapshots";
import type { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useSnapshotCloneTargets } from "@/hooks/use-server-snapshots";
import { getErrorMessage } from "@/lib/utils";
import type { ServerSnapshotSummary } from "@/services/database/snapshots";
import { ServerError } from "@/types/responses";
import { IconCancel, IconCopy } from "@tabler/icons-react";
import {
  SNAPSHOT_SECTIONS,
  type SnapshotSection,
} from "@tmcontrolpanel/shared";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SectionPicker, WarningList } from "./snapshot-sections";

export default function CloneSnapshotModal({
  closeModal,
  onSubmit,
  serverId,
  data: snapshot,
}: DefaultModalProps<ServerSnapshotSummary>) {
  const targets = useSnapshotCloneTargets(serverId ?? "", true);
  const [target, setTarget] = useState("");
  const [sections, setSections] = useState<SnapshotSection[]>([
    ...SNAPSHOT_SECTIONS,
  ]);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!snapshot || !serverId) return null;

  const handleClone = () => {
    startTransition(async () => {
      try {
        const { data, error } = await cloneServerSnapshot(
          serverId,
          snapshot.id,
          target,
          sections,
        );
        if (error) throw new ServerError(error, "CloneServerSnapshotError");
        toast.success("Snapshot cloned");
        onSubmit?.();
        if (data.warnings.length > 0) setWarnings(data.warnings);
        else closeModal?.();
      } catch (error) {
        toast.error("Failed to clone snapshot", {
          description: getErrorMessage(error),
        });
      }
    });
  };

  return (
    <ModalContent
      aria-describedby="clone-snapshot-description"
      showCloseButton={!isPending}
      onEscapeKeyDown={(event) => {
        if (isPending) event.preventDefault();
      }}
    >
      <DialogHeader className="pr-6">
        <DialogTitle>Clone to server</DialogTitle>
        <DialogDescription id="clone-snapshot-description">
          Applies the chosen parts of &quot;{snapshot.name}&quot; to another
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
          <div className="flex flex-col gap-2">
            <Label htmlFor="clone-target">Target server</Label>
            {targets.isPending ? (
              <Skeleton className="h-9 w-full" />
            ) : targets.error ? (
              <span className="text-sm text-destructive">
                Failed to load servers: {getErrorMessage(targets.error)}
              </span>
            ) : targets.data.length === 0 ? (
              <span className="text-sm text-muted-foreground">
                You are not an admin of any other server.
              </span>
            ) : (
              <Select
                value={target}
                onValueChange={setTarget}
                disabled={isPending}
              >
                <SelectTrigger id="clone-target" className="w-full">
                  <SelectValue placeholder="Select a server" />
                </SelectTrigger>
                <SelectContent>
                  {targets.data.map((server) => (
                    <SelectItem key={server.id} value={server.id}>
                      {server.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <SectionPicker
            idPrefix="clone"
            sections={sections}
            onChange={setSections}
            disabled={isPending}
          />
          <p className="text-sm text-muted-foreground">
            The target&apos;s current setup is snapshotted first. Plugins that
            are not in the snapshot get disabled there.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={closeModal} disabled={isPending}>
              <IconCancel />
              Cancel
            </Button>
            <Button
              onClick={handleClone}
              disabled={isPending || !target || sections.length === 0}
            >
              <IconCopy />
              {isPending ? "Cloning..." : "Clone"}
            </Button>
          </DialogFooter>
        </>
      )}
    </ModalContent>
  );
}
