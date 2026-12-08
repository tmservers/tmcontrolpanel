"use client";

import { deleteCloudServer } from "@/actions/cloud/servers";
import { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { queryKeys } from "@/lib/api-client/query";
import { listStacks } from "@/lib/cloud/stacks";
import type { CloudServer } from "@/lib/cloud/types";
import { getErrorMessage } from "@/lib/utils";
import { IconLoader2, IconUnlink } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState, useTransition } from "react";
import { toast } from "sonner";

export default function UnlinkMachineModal({
  data,
  closeModal,
}: DefaultModalProps<{ projectId: string; server: CloudServer }>) {
  const queryClient = useQueryClient();
  const [isPending, startTransition] = useTransition();
  const [stopStacks, setStopStacks] = useState(false);

  if (!data) return null;
  const { projectId, server } = data;
  const hasStacks = listStacks(server.name, server.tags).length > 0;
  const reachable = server.status === "running";

  const unlink = () =>
    startTransition(async () => {
      try {
        const { error } = await deleteCloudServer(projectId, server.id, {
          stopStacks,
        });
        if (error) throw new Error(error);
        toast.success(`${server.name} unlinked`);
        closeModal?.();
        await queryClient.invalidateQueries({
          queryKey: queryKeys.cloud.servers(projectId),
        });
      } catch (error) {
        toast.error("Error unlinking machine", {
          description: getErrorMessage(error),
        });
      }
    });

  return (
    <ModalContent aria-describedby="unlink-machine-description">
      <DialogHeader className="pr-6">
        <DialogTitle className="break-words">Unlink {server.name}</DialogTitle>
        <DialogDescription id="unlink-machine-description">
          The machine is removed from the panel. The host itself is not touched:
          its files stay and anything running keeps running.
        </DialogDescription>
      </DialogHeader>

      {hasStacks && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Checkbox
              id="unlink-stop-stacks"
              checked={stopStacks}
              disabled={!reachable || isPending}
              onCheckedChange={(checked) => setStopStacks(checked === true)}
            />
            <Label htmlFor="unlink-stop-stacks">
              Stop its Trackmania servers first
            </Label>
          </div>
          {!reachable && (
            <p className="text-xs text-muted-foreground">
              The machine can&apos;t be reached, so its servers can&apos;t be
              stopped.
            </p>
          )}
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={closeModal}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={isPending}
          onClick={unlink}
        >
          {isPending ? (
            <IconLoader2 className="animate-spin" />
          ) : (
            <IconUnlink />
          )}
          Unlink
        </Button>
      </DialogFooter>
    </ModalContent>
  );
}
