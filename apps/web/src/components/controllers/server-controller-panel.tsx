"use client";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useServerController } from "@/hooks/use-server-controller";
import { getErrorMessage } from "@/lib/utils";
import ControllerOverview from "./controller-overview";
import ControllerSetup from "./controller-setup";

export function ServerControllerPanel({ serverId }: { serverId: string }) {
  const query = useServerController(serverId);

  if (query.error && !query.data) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="text-sm break-words text-destructive">
          Failed to load the server controller: {getErrorMessage(query.error)}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => query.refetch()}
        >
          Retry
        </Button>
      </div>
    );
  }

  if (!query.data) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const info = query.data;
  return info.link ? (
    <ControllerOverview serverId={serverId} info={info} link={info.link} />
  ) : (
    <ControllerSetup key={serverId} serverId={serverId} info={info} />
  );
}
