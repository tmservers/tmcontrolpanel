"use client";

import { DataTable } from "@/components/table/data-table";
import { Badge } from "@/components/ui/badge";
import { Hint } from "@/components/ui/hint";
import type {
  MetricsPluginRow,
  MetricsProcessRow,
  MetricsRouteRow,
} from "@/lib/metrics-summary";
import type { ColumnDef } from "@tanstack/react-table";
import {
  formatCount,
  formatMs,
  formatSeconds,
  formatSize,
  formatUptime,
} from "./format";

const processColumns: ColumnDef<MetricsProcessRow>[] = [
  { accessorKey: "node", header: "Node" },
  { accessorKey: "worker", header: "Worker" },
  {
    accessorKey: "up",
    header: "Status",
    cell: ({ row: { original: p } }) =>
      p.up === null ? (
        "—"
      ) : (
        <Hint
          label={
            p.up
              ? "Process is reporting metrics"
              : "Process did not answer the last metrics scrape"
          }
          wrap
        >
          <Badge variant={p.up ? "outline" : "destructive"}>
            {p.up ? "Up" : "Not responding"}
          </Badge>
        </Hint>
      ),
  },
  {
    id: "uptime",
    header: "Uptime",
    // Relative to the render, which follows every refetch
    cell: ({ row }) => formatUptime(row.original.startedAt, Date.now()),
  },
  {
    accessorKey: "memoryBytes",
    header: "Memory",
    cell: ({ row }) => formatSize(row.original.memoryBytes),
  },
  {
    accessorKey: "heapBytes",
    header: "Heap",
    cell: ({ row }) => formatSize(row.original.heapBytes),
  },
  {
    accessorKey: "cpuSeconds",
    header: "CPU time",
    cell: ({ row }) => formatSeconds(row.original.cpuSeconds),
  },
  {
    accessorKey: "eventLoopP99Ms",
    header: "Event loop p99",
    cell: ({ row }) => formatMs(row.original.eventLoopP99Ms),
  },
  {
    id: "servers",
    header: "Servers connected / managed",
    cell: ({ row: { original: p } }) =>
      `${formatCount(p.serversConnected)} / ${formatCount(p.serversManaged)}`,
  },
  {
    accessorKey: "leasesOwned",
    header: "Leases",
    cell: ({ row }) => formatCount(row.original.leasesOwned),
  },
  {
    accessorKey: "wsConnections",
    header: "WS connections",
    cell: ({ row }) => formatCount(row.original.wsConnections),
  },
];

const pluginColumns: ColumnDef<MetricsPluginRow>[] = [
  { accessorKey: "plugin", header: "Plugin" },
  {
    accessorKey: "errors",
    header: "Errors",
    cell: ({ row }) => formatCount(row.original.errors),
  },
  {
    accessorKey: "timeouts",
    header: "Timeouts",
    cell: ({ row }) => formatCount(row.original.timeouts),
  },
  {
    accessorKey: "faults",
    header: "Faults",
    cell: ({ row }) => formatCount(row.original.faults),
  },
  {
    accessorKey: "executions",
    header: "Executions",
    cell: ({ row }) => formatCount(row.original.executions),
  },
  {
    accessorKey: "avgMs",
    header: "Average",
    cell: ({ row }) => formatMs(row.original.avgMs),
  },
  {
    accessorKey: "p95Ms",
    header: "p95",
    cell: ({ row }) => formatMs(row.original.p95Ms),
  },
];

const routeColumns: ColumnDef<MetricsRouteRow>[] = [
  { accessorKey: "method", header: "Method" },
  { accessorKey: "route", header: "Route" },
  {
    accessorKey: "requests",
    header: "Requests",
    cell: ({ row }) => formatCount(row.original.requests),
  },
  {
    accessorKey: "serverErrors",
    header: "5xx",
    cell: ({ row }) => formatCount(row.original.serverErrors),
  },
  {
    accessorKey: "avgMs",
    header: "Average",
    cell: ({ row }) => formatMs(row.original.avgMs),
  },
  {
    accessorKey: "p95Ms",
    header: "p95",
    cell: ({ row }) => formatMs(row.original.p95Ms),
  },
];

const Section = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <section className="flex flex-col gap-3">
    <h2 className="text-xl font-semibold">{title}</h2>
    {children}
  </section>
);

export function ProcessesTable({ rows }: { rows: MetricsProcessRow[] }) {
  return (
    <Section title="Processes">
      <DataTable
        columns={processColumns}
        data={rows}
        getRowId={(row) => `${row.node}/${row.worker}`}
      />
    </Section>
  );
}

export function PluginsTable({ rows }: { rows: MetricsPluginRow[] }) {
  return (
    <Section title="Plugins">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No sandboxed plugin activity yet.
        </p>
      ) : (
        <DataTable
          columns={pluginColumns}
          data={rows}
          getRowId={(row) => row.plugin}
        />
      )}
    </Section>
  );
}

export function RoutesTable({ rows }: { rows: MetricsRouteRow[] }) {
  return (
    <Section title="HTTP routes">
      <DataTable
        columns={routeColumns}
        data={rows}
        getRowId={(row) => `${row.method} ${row.route}`}
        pagination
      />
    </Section>
  );
}
