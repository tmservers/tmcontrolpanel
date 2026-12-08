"use client";

import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { Badge } from "@/components/ui/badge";
import { Copy } from "@/components/ui/copy";
import type {
  CloudCapabilities,
  CloudServer,
  CloudServerStatus,
} from "@/lib/cloud/types";
import { capitalize, cn } from "@/lib/utils";
import { ColumnDef } from "@tanstack/react-table";
import CloudServerRowActions from "./cloud-server-row-actions";

const TRANSITIONING = "bg-amber-500/15 text-amber-700 dark:text-amber-400";

const STATUS_CLASSES: Record<CloudServerStatus, string> = {
  running: "bg-green-500/15 text-green-700 dark:text-green-400",
  creating: TRANSITIONING,
  starting: TRANSITIONING,
  stopping: TRANSITIONING,
  rebuilding: TRANSITIONING,
  deleting: "bg-destructive/10 text-destructive",
  off: "bg-muted text-muted-foreground",
  unknown: "bg-muted text-muted-foreground",
};

export const createCloudServerColumns = (
  projectId: string,
  capabilities?: CloudCapabilities,
): ColumnDef<CloudServer>[] => [
  {
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Server Name"} />
    ),
  },
  {
    accessorKey: "status",
    header: () => <span>Status</span>,
    cell: ({ row }) => (
      <Badge className={cn(STATUS_CLASSES[row.original.status])}>
        {capitalize(row.original.status)}
      </Badge>
    ),
  },
  {
    accessorKey: "ipv4",
    header: () => <span>Public IPv4</span>,
    cell: ({ row }) =>
      row.original.ipv4 ? (
        <Copy
          text={row.original.ipv4}
          aria-label={`Copy IP address ${row.original.ipv4}`}
          className="-ml-2 bg-transparent"
        />
      ) : (
        <span className="text-muted-foreground">-</span>
      ),
  },
  // Own machines have no provider type or location
  ...(capabilities?.create === false
    ? []
    : [
        {
          accessorKey: "serverType",
          header: () => <span>Server Type</span>,
        },
        {
          accessorKey: "location",
          header: () => <span>Location</span>,
        },
      ]),
  {
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Created At"} />
    ),
    cell: ({ row }) => {
      const date = new Date(row.original.createdAt);
      return (
        <span>
          {date.toLocaleDateString()} {date.toLocaleTimeString()}
        </span>
      );
    },
  },
  {
    id: "actions",
    cell: ({ row }) => (
      <CloudServerRowActions
        projectId={projectId}
        server={row.original}
        capabilities={capabilities}
      />
    ),
  },
];
