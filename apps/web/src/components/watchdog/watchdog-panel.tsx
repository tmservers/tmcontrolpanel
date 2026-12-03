"use client";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import WatchdogForm from "@/forms/watchdog/watchdog-form";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { useServerWatchdog } from "@/hooks/use-server-watchdog";
import { generatePath, getErrorMessage } from "@/lib/utils";
import { routes } from "@/routes";
import Link from "next/link";

export function ServerWatchdogPanel({ serverId }: { serverId: string }) {
  const query = useServerWatchdog(serverId);
  useQueryErrorToast(query.error, "Failed to fetch watchdog settings");

  if (query.error && !query.data) {
    return (
      <span>
        Failed to load watchdog settings: {getErrorMessage(query.error)}
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Watchdog events (<code>watchdog.*</code>) are sent through this
        server&apos;s{" "}
        <Link
          href={generatePath(routes.servers.webhooks, { id: serverId })}
          className="underline"
        >
          webhooks
        </Link>
        .
      </p>
      <Card className="p-4 sm:p-6">
        {query.data && query.isFetchedAfterMount ? (
          <WatchdogForm
            key={serverId}
            serverId={serverId}
            watchdog={query.data}
          />
        ) : (
          <Skeleton className="h-96 max-w-92" />
        )}
      </Card>
    </div>
  );
}
