"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useAdminMetrics } from "@/hooks/use-admin-metrics";
import { formatDuration } from "@/lib/utils";
import { EventArchive, LeaseLosses, MetricsTotals } from "./metrics-overview";
import { PluginsTable, ProcessesTable, RoutesTable } from "./metrics-tables";

export default function AdminMetrics() {
  const { data, error } = useAdminMetrics();

  if (!data) {
    return error ? (
      <p role="alert" className="text-sm text-destructive">
        Couldn&apos;t load metrics: {error.message}
      </p>
    ) : (
      <div className="flex flex-col gap-4" aria-busy="true">
        <span className="sr-only">Loading metrics</span>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Couldn&apos;t refresh metrics, showing the last result:{" "}
          {error.message}
        </p>
      )}
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        <ul className="flex flex-wrap gap-x-4">
          {data.nodes.map((node) => (
            <li key={node.nodeId}>
              <span className="font-medium text-foreground">{node.nodeId}</span>{" "}
              updated {formatDuration(Date.now() - node.collectedAt)} ago
            </li>
          ))}
        </ul>
        <p>Counters are totals since each process started.</p>
      </div>
      <MetricsTotals summary={data} />
      {data.archive && <EventArchive archive={data.archive} />}
      <ProcessesTable rows={data.processes} />
      <PluginsTable rows={data.plugins} />
      <RoutesTable rows={data.routes} />
      <LeaseLosses losses={data.totals.leasesLost} />
    </div>
  );
}
