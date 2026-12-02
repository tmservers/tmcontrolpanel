"use client";

import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { Hint } from "@/components/ui/hint";
import type { WebhookDeliveryRow } from "@/services/database/webhooks";
import { ColumnDef } from "@tanstack/react-table";
import DeliveryStatusBadge from "./delivery-status-badge";

export const deliveryColumns: ColumnDef<WebhookDeliveryRow>[] = [
  {
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Time" />
    ),
    cell: ({ row }) => row.original.createdAt.toLocaleString(),
  },
  {
    accessorKey: "event",
    header: "Event",
    cell: ({ row }) => <code className="text-xs">{row.original.event}</code>,
  },
  {
    id: "server",
    header: "Server",
    cell: ({ row }) => row.original.server.name,
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <DeliveryStatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "attempts",
    header: "Attempts",
  },
  {
    accessorKey: "responseStatus",
    header: "HTTP",
    cell: ({ row }) => row.original.responseStatus ?? "-",
  },
  {
    accessorKey: "durationMs",
    header: "Duration",
    cell: ({ row }) =>
      row.original.durationMs === null ? "-" : `${row.original.durationMs} ms`,
  },
  {
    accessorKey: "error",
    header: "Error",
    cell: ({ row }) =>
      row.original.error ? (
        <Hint label={row.original.error}>
          <span className="block max-w-48 truncate">{row.original.error}</span>
        </Hint>
      ) : (
        "-"
      ),
  },
  {
    id: "nextAttemptAt",
    header: "Next retry",
    cell: ({ row }) => {
      const { status, nextAttemptAt } = row.original;
      return status === "pending" && nextAttemptAt
        ? nextAttemptAt.toLocaleString()
        : "-";
    },
  },
];
