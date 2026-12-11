"use client";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import StatusPageForm from "@/forms/status-page/status-page-form";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { useServerStatusPage } from "@/hooks/use-server-status-page";
import { getErrorMessage } from "@/lib/utils";
import { StatusPageShare } from "./status-page-share";

export function StatusPagePanel({ serverId }: { serverId: string }) {
  const query = useServerStatusPage(serverId);
  useQueryErrorToast(query.error, "Failed to fetch status page settings");

  if (query.error && !query.data) {
    return (
      <span>
        Failed to load status page settings: {getErrorMessage(query.error)}
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-4 sm:p-6">
        {query.data && query.isFetchedAfterMount ? (
          <StatusPageForm
            key={serverId}
            serverId={serverId}
            settings={query.data.settings}
          />
        ) : (
          <Skeleton className="h-72 max-w-92" />
        )}
      </Card>
      {query.data && query.isFetchedAfterMount && (
        <StatusPageShare
          serverId={serverId}
          slug={query.data.slug}
          enabled={query.data.settings.enabled}
        />
      )}
    </div>
  );
}
