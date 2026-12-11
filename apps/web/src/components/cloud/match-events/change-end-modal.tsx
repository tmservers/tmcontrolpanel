"use client";

import { changeMatchEventEnd } from "@/actions/cloud/match-events";
import type { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import type { MatchEventRow } from "@/services/cloud/match-events";
import { ServerError } from "@/types/responses";
import { IconDeviceFloppy, IconLoader2 } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { fromLocalInput, toLocalInput } from "./helpers";

const MAX_MS = 7 * 24 * 60 * 60_000;

export default function ChangeEndModal({
  data,
  closeModal,
}: DefaultModalProps<{ projectId: string; event: MatchEventRow }>) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(
    data ? toLocalInput(data.event.endsAt) : "",
  );
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  if (!data) return null;
  const { projectId, event } = data;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const end = fromLocalInput(value);
    if (Number.isNaN(end.getTime())) return setError("End is required");
    if (end.getTime() <= Math.max(Date.now(), event.startsAt.getTime())) {
      return setError("The end must be in the future and after the start");
    }
    if (end.getTime() - event.startsAt.getTime() > MAX_MS) {
      return setError("An event lasts at most 7 days");
    }
    setError(undefined);
    setPending(true);
    try {
      const { error } = await changeMatchEventEnd(
        projectId,
        event.id,
        end.toISOString(),
      );
      if (error) throw new ServerError(error, "ChangeMatchEventEndError");
      toast.success("End time changed");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.cloud.matchEvents(projectId),
      });
      closeModal?.();
    } catch (err) {
      toast.error("Failed to change the end time", {
        description: getErrorMessage(err),
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <ModalContent>
      <DialogHeader className="pr-6">
        <DialogTitle className="break-words">
          Change end time of {event.name}
        </DialogTitle>
        <DialogDescription>
          Times are in your local time zone.
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="match-event-end">End</Label>
          <Input
            id="match-event-end"
            type="datetime-local"
            value={value}
            error={!!error}
            onChange={(e) => setValue(e.target.value)}
          />
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
        <Button type="submit" disabled={pending} className="sm:self-end">
          {pending ? (
            <IconLoader2 className="animate-spin" />
          ) : (
            <IconDeviceFloppy />
          )}
          Save
        </Button>
      </form>
    </ModalContent>
  );
}
