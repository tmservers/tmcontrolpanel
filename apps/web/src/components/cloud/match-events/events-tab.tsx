"use client";

import { DataTable } from "@/components/table/data-table";
import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type {
  MatchEventRow,
  MatchSetupRow,
} from "@/services/cloud/match-events";
import type { ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import EventRowActions from "./event-row-actions";
import { STATUS_CLASSES, formatWhen, statusLabel } from "./helpers";

const dash = <span className="text-muted-foreground">-</span>;

export default function EventsTab({
  projectId,
  events,
  setups,
  loginCount,
  canManage,
}: {
  projectId: string;
  events: MatchEventRow[];
  setups: MatchSetupRow[];
  loginCount: number;
  canManage: boolean;
}) {
  const columns = useMemo<ColumnDef<MatchEventRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Name" />
        ),
        cell: ({ row }) => (
          <span className="font-medium">{row.original.name}</span>
        ),
      },
      {
        accessorKey: "status",
        header: () => <span>Status</span>,
        cell: ({ row }) => (
          <div className="flex min-w-48 max-w-80 flex-col items-start gap-1">
            <Badge className={cn(STATUS_CLASSES[row.original.status])}>
              {statusLabel(row.original)}
            </Badge>
            {row.original.note && (
              <span
                className={cn(
                  "text-xs whitespace-normal",
                  row.original.status === "failed"
                    ? "text-destructive"
                    : "text-muted-foreground",
                )}
              >
                {row.original.note}
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "startsAt",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Start" />
        ),
        cell: ({ row }) => formatWhen(row.original.startsAt),
      },
      {
        accessorKey: "endsAt",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="End" />
        ),
        cell: ({ row }) => formatWhen(row.original.endsAt),
      },
      {
        id: "plan",
        header: () => <span>Plan and location</span>,
        cell: ({ row }) =>
          `${row.original.serverType} · ${row.original.location}`,
      },
      {
        id: "setup",
        accessorFn: (row) => row.setup?.name ?? "",
        header: () => <span>Setup</span>,
        cell: ({ row }) => row.original.setup?.name ?? dash,
      },
      {
        accessorKey: "login",
        header: () => <span>Login</span>,
        cell: ({ row }) => row.original.login ?? dash,
      },
      {
        id: "actions",
        cell: ({ row }) => (
          <EventRowActions
            projectId={projectId}
            event={row.original}
            setups={setups}
            loginCount={loginCount}
            canManage={canManage}
          />
        ),
      },
    ],
    [projectId, setups, loginCount, canManage],
  );

  if (events.length === 0) {
    return (
      <Card className="p-4 text-sm text-muted-foreground">
        No match events yet.
        {canManage && " Plan one with the button above."}
      </Card>
    );
  }

  return (
    <DataTable
      columns={columns}
      data={events}
      getRowId={(event) => event.id}
      filter
    />
  );
}
