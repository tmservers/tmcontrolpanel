"use client";

import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { Badge } from "@/components/ui/badge";
import { Hint } from "@/components/ui/hint";
import { formatTimeToAgo } from "@/lib/utils";
import type { ServerSnapshotSummary } from "@/services/database/snapshots";
import { ColumnDef } from "@tanstack/react-table";
import SnapshotActions from "./snapshot-actions";

export const createSnapshotColumns = (
  serverId: string,
  refetch: () => void,
): ColumnDef<ServerSnapshotSummary>[] => [
  {
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Name" />
    ),
  },
  {
    accessorKey: "trigger",
    header: "Type",
    cell: ({ row }) => (
      <Badge
        variant={row.original.trigger === "manual" ? "default" : "secondary"}
      >
        {row.original.trigger === "manual" ? "Manual" : "Automatic"}
      </Badge>
    ),
  },
  {
    accessorKey: "createdBy",
    header: "Created by",
    cell: ({ row }) => row.original.createdBy ?? "System",
  },
  {
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Created" />
    ),
    cell: ({ row }) => (
      <Hint label={row.original.createdAt.toLocaleString()}>
        <span>{formatTimeToAgo(row.original.createdAt)}</span>
      </Hint>
    ),
  },
  {
    id: "actions",
    cell: ({ row }) => (
      <SnapshotActions
        serverId={serverId}
        snapshot={row.original}
        refetch={refetch}
      />
    ),
  },
];
