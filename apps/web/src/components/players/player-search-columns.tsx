"use client";

import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { TmText } from "@/components/tm-text";
import { Badge } from "@/components/ui/badge";
import { stripTmLinks } from "@/lib/tmtags";
import type { PlayerSearchResult } from "@/services/database/player-profiles";
import { ColumnDef } from "@tanstack/react-table";
import { formatDate, ServerLink } from "./player-profile-columns";
import { PlayerProfileLink } from "./player-profile-link";

export const playerSearchColumns: ColumnDef<PlayerSearchResult>[] = [
  {
    accessorKey: "nickName",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Player" />
    ),
    cell: ({ row }) => (
      <div className="flex flex-col items-start">
        <PlayerProfileLink
          login={row.original.login}
          className="truncate font-medium"
        >
          <TmText text={stripTmLinks(row.original.nickName)} />
        </PlayerProfileLink>
        <span className="truncate text-muted-foreground">
          {row.original.login}
        </span>
      </div>
    ),
  },
  {
    accessorKey: "lastSeen",
    sortingFn: "datetime",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Last seen" />
    ),
    cell: ({ row }) =>
      row.original.lastSeen
        ? formatDate(row.original.lastSeen)
        : "Before tracking",
  },
  {
    id: "lastServer",
    accessorFn: (player) => player.lastServer?.name ?? "",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Last server" />
    ),
    cell: ({ row }) => {
      const server = row.original.lastServer;
      return server ? <ServerLink id={server.id} name={server.name} /> : "-";
    },
  },
  {
    accessorKey: "online",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Status" />
    ),
    cell: ({ row }) => row.original.online && <Badge>Online</Badge>,
  },
];
