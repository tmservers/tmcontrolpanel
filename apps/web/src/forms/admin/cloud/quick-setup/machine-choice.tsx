"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCloudServers } from "@/hooks/use-cloud-queries";
import { stackNumbers } from "@/lib/cloud/stacks";
import type { CloudServer } from "@/lib/cloud/types";
import { getErrorMessage } from "@/lib/utils";
import { IconArrowNarrowRight, IconLoader2 } from "@tabler/icons-react";
import { useState } from "react";

// Not a valid server id, so it can't collide with a machine named "new"
const NEW_SERVER = ":new";

export type ServerTarget = CloudServer | "new";

export default function MachineChoice({
  projectId,
  initialTarget,
  onContinue,
}: {
  projectId: string;
  initialTarget: ServerTarget;
  onContinue: (target: ServerTarget) => void;
}) {
  const { data, error, isPending, isError, isFetching, refetch } =
    useCloudServers(projectId);
  const [selected, setSelected] = useState(
    initialTarget === "new" ? NEW_SERVER : initialTarget.id,
  );

  const machines = data?.filter(
    (m) => m.tags.type === "dedi" && m.status === "running",
  );
  const machine = machines?.find((m) => m.id === selected);
  // A previously picked machine can't be confirmed until the list is back
  const waiting = selected !== NEW_SERVER && isPending;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-2">
        <Label htmlFor="quick-setup-machine">Server</Label>
        <Select
          value={waiting ? "" : machine ? selected : NEW_SERVER}
          onValueChange={(value) => {
            if (value) setSelected(value);
          }}
        >
          <SelectTrigger id="quick-setup-machine" className="w-full min-w-0">
            <SelectValue placeholder="Loading machines…" />
          </SelectTrigger>
          <SelectContent className="z-9999 max-w-[95vw]">
            <SelectItem value={NEW_SERVER} className="cursor-pointer">
              New server
            </SelectItem>
            {machines?.map((m) => {
              const count = stackNumbers(m.tags).length;
              return (
                <SelectItem key={m.id} value={m.id} className="cursor-pointer">
                  {m.name} · {m.ipv4 ?? "no IP"} · {count} Trackmania{" "}
                  {count === 1 ? "server" : "servers"}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>

        {isPending && (
          <p
            role="status"
            className="flex items-center gap-2 text-xs text-muted-foreground"
          >
            <IconLoader2 className="size-3 animate-spin" />
            Loading existing machines…
          </p>
        )}
        {isError && (
          <div className="flex flex-col items-start gap-2">
            <p role="alert" className="text-sm text-destructive">
              Failed to load existing machines: {getErrorMessage(error)}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={() => refetch()}
            >
              Try again
            </Button>
          </div>
        )}
      </div>

      <Button
        type="button"
        className="sm:self-end"
        disabled={waiting}
        onClick={() => onContinue(machine ?? "new")}
      >
        Continue
        <IconArrowNarrowRight />
      </Button>
    </div>
  );
}
