"use client";

import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { Badge } from "@/components/ui/badge";
import { Hint } from "@/components/ui/hint";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatTimeToAgo } from "@/lib/utils";
import type { WebhookRow } from "@/services/database/webhooks";
import { ColumnDef } from "@tanstack/react-table";
import DeliveryStatusBadge from "./delivery-status-badge";
import WebhookActions from "./webhook-actions";

export const createWebhookColumns = (
  refetch: () => void,
  { canManage }: { canManage: boolean },
): ColumnDef<WebhookRow>[] => [
  {
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Name" />
    ),
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span>{row.original.name}</span>
        {row.original.clientId && (
          <span className="text-xs text-muted-foreground">
            Managed by {row.original.clientId}
          </span>
        )}
      </div>
    ),
  },
  {
    accessorKey: "type",
    header: "Type",
    cell: ({ row }) => (
      <Badge variant="secondary">
        {row.original.type === "discord" ? "Discord" : "Generic"}
      </Badge>
    ),
  },
  {
    accessorKey: "urlPreview",
    header: "Target",
    cell: ({ row }) => (
      <code className="text-xs text-muted-foreground">
        {row.original.urlPreview}
      </code>
    ),
  },
  {
    id: "events",
    header: "Events",
    cell: ({ row }) => {
      const { events } = row.original;
      return (
        <Tooltip>
          <TooltipTrigger asChild openOnTap>
            <button type="button" className="underline decoration-dotted">
              {events.length} {events.length === 1 ? "event" : "events"}
            </button>
          </TooltipTrigger>
          <TooltipContent>
            <ul>
              {events.map((event) => (
                <li key={event}>{event}</li>
              ))}
            </ul>
          </TooltipContent>
        </Tooltip>
      );
    },
  },
  {
    accessorKey: "enabled",
    header: "Enabled",
    cell: ({ row }) => (
      <Badge variant={row.original.enabled ? "default" : "outline"}>
        {row.original.enabled ? "Enabled" : "Disabled"}
      </Badge>
    ),
  },
  {
    id: "lastDelivery",
    header: "Last delivery",
    cell: ({ row }) => {
      const delivery = row.original.lastDelivery;
      if (!delivery) return "Never";
      return (
        <div className="flex items-center gap-2">
          <DeliveryStatusBadge status={delivery.status} />
          <Hint label={delivery.createdAt.toLocaleString()}>
            <span className="text-muted-foreground">
              {formatTimeToAgo(delivery.createdAt)}
            </span>
          </Hint>
        </div>
      );
    },
  },
  ...(canManage
    ? [
        {
          id: "actions",
          cell: ({ row }) => (
            <WebhookActions webhook={row.original} refetch={refetch} />
          ),
        } satisfies ColumnDef<WebhookRow>,
      ]
    : []),
];
