"use client";

import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { TmText } from "@/components/tm-text";
import { Badge } from "@/components/ui/badge";
import { Hint } from "@/components/ui/hint";
import { formatDuration, formatTime, generatePath } from "@/lib/utils";
import { routes } from "@/routes";
import type {
  PlayerChatEntry,
  PlayerProfile,
  PlayerProfileRecord,
} from "@/services/database/player-profiles";
import { Column, ColumnDef } from "@tanstack/react-table";
import { gameModeLabel } from "@tmcontrolpanel/shared";
import Link from "next/link";
import { ChatMessageText } from "./chat-message-text";

type Moderation = NonNullable<PlayerProfile["moderation"]>;

const ACTION_LABELS: Record<string, string> = {
  "server.players.kick": "Kicked",
  "server.players.banlist.add": "Banned",
  "server.players.banlist.remove": "Unbanned",
  "server.players.blacklist.add": "Blacklisted",
  "server.players.blacklist.remove": "Removed from blacklist",
  "server.players.guestlist.add": "Added to guestlist",
  "server.players.guestlist.remove": "Removed from guestlist",
  "server.players.spectator.set": "Spectator status changed",
  "group.bans.add": "Group ban",
  "group.bans.remove": "Group unban",
};

export const formatDate = (date: Date) =>
  `${date.toLocaleDateString()} ${date.toLocaleTimeString()}`;

const sortableHeader = <T,>(title: string) =>
  function Header({ column }: { column: Column<T, unknown> }) {
    return <DataTableColumnHeader column={column} title={title} />;
  };

export function ServerLink({ id, name }: { id: string; name: string }) {
  return (
    // Records is the server page every member can open, connected or not
    <Link
      href={generatePath(routes.servers.records, { id })}
      className="hover:underline"
    >
      {name}
    </Link>
  );
}

export const nicknameColumns: ColumnDef<PlayerProfile["nicknames"][number]>[] =
  [
    {
      accessorKey: "nickName",
      header: sortableHeader("Nickname"),
      cell: ({ row }) => <TmText text={row.original.nickName} />,
    },
    {
      accessorKey: "firstSeen",
      header: sortableHeader("First seen"),
      cell: ({ row }) => formatDate(row.original.firstSeen),
    },
    {
      accessorKey: "lastSeen",
      header: sortableHeader("Last seen"),
      cell: ({ row }) => formatDate(row.original.lastSeen),
    },
  ];

export const serverColumns: ColumnDef<PlayerProfile["servers"][number]>[] = [
  {
    accessorKey: "serverName",
    header: sortableHeader("Server"),
    cell: ({ row }) =>
      row.original.deleted ? (
        <span className="text-muted-foreground">
          {row.original.serverName} (deleted)
        </span>
      ) : (
        <ServerLink id={row.original.serverId} name={row.original.serverName} />
      ),
  },
  { accessorKey: "sessions", header: sortableHeader("Sessions") },
  {
    accessorKey: "playtimeMs",
    header: sortableHeader("Playtime"),
    cell: ({ row }) => formatDuration(row.original.playtimeMs),
  },
  {
    accessorKey: "firstSeen",
    header: sortableHeader("First seen"),
    cell: ({ row }) => formatDate(row.original.firstSeen),
  },
  {
    accessorKey: "lastSeen",
    header: sortableHeader("Last seen"),
    cell: ({ row }) => formatDate(row.original.lastSeen),
  },
  {
    accessorKey: "online",
    header: sortableHeader("Status"),
    cell: ({ row }) =>
      row.original.online ? (
        <Badge>Online</Badge>
      ) : (
        <span className="text-muted-foreground">Offline</span>
      ),
  },
];

// Server-paginated, so only fields the records endpoint sorts on get sortable headers
export const createRecordColumns = (): ColumnDef<PlayerProfileRecord>[] => [
  {
    accessorKey: "mapName",
    header: "Map",
    cell: ({ row }) => <TmText text={row.original.mapName} />,
  },
  {
    accessorKey: "time",
    header: sortableHeader("Time"),
    cell: ({ row }) =>
      row.original.time === -1 ? "DNF" : formatTime(row.original.time),
  },
  {
    accessorKey: "round",
    header: sortableHeader("Round"),
    cell: ({ row }) => row.original.round ?? "—",
  },
  {
    accessorKey: "points",
    header: sortableHeader("Points"),
    cell: ({ row }) => row.original.points ?? "—",
  },
  {
    accessorKey: "mode",
    header: "Mode",
    cell: ({ row }) =>
      row.original.mode ? gameModeLabel(row.original.mode) : "—",
  },
  {
    accessorKey: "serverName",
    header: "Server",
    cell: ({ row }) => {
      const { serverId, serverName } = row.original;
      return serverId && serverName ? (
        <ServerLink id={serverId} name={serverName} />
      ) : (
        "—"
      );
    },
  },
  {
    accessorKey: "createdAt",
    header: sortableHeader("Date"),
    // Paginated responses aren't date-revived
    cell: ({ row }) => formatDate(new Date(row.original.createdAt)),
  },
];

export const moderationColumns: ColumnDef<Moderation["entries"][number]>[] = [
  {
    accessorKey: "action",
    header: sortableHeader("Action"),
    cell: ({ row }) =>
      ACTION_LABELS[row.original.action] ?? row.original.action,
  },
  {
    accessorKey: "scopeName",
    header: sortableHeader("Server or group"),
    cell: ({ row }) => (
      <span>
        {row.original.scopeName}
        {row.original.scope === "group" && (
          <Badge variant="outline" className="ml-2">
            Group
          </Badge>
        )}
      </span>
    ),
  },
  {
    accessorKey: "reason",
    header: "Reason",
    enableSorting: false,
    cell: ({ row }) => (
      <span className="wrap-anywhere">{row.original.reason ?? "—"}</span>
    ),
  },
  {
    id: "actor",
    header: "By",
    enableSorting: false,
    cell: ({ row }) => {
      const { actor, viaApi } = row.original;
      if (actor) return <TmText text={actor.nickName} />;
      return viaApi ? "API" : "System";
    },
  },
  {
    accessorKey: "createdAt",
    header: sortableHeader("Date"),
    cell: ({ row }) => formatDate(row.original.createdAt),
  },
];

export const groupBanColumns: ColumnDef<Moderation["groupBans"][number]>[] = [
  { accessorKey: "groupName", header: sortableHeader("Group") },
  {
    accessorKey: "reason",
    header: "Reason",
    enableSorting: false,
    cell: ({ row }) => (
      <span className="wrap-anywhere">{row.original.reason || "—"}</span>
    ),
  },
  {
    accessorKey: "expiresAt",
    header: sortableHeader("Expires"),
    cell: ({ row }) => {
      const date = row.original.expiresAt;
      if (!date) return "Permanent";
      if (date.getTime() <= Date.now()) {
        return (
          <Hint label={formatDate(date)}>
            <span className="text-muted-foreground">Expired</span>
          </Hint>
        );
      }
      return formatDate(date);
    },
  },
  {
    id: "bannedBy",
    header: "Banned by",
    enableSorting: false,
    cell: ({ row }) => {
      const bannedBy = row.original.bannedBy;
      return bannedBy ? <TmText text={bannedBy.nickName} /> : "—";
    },
  },
];

// Server-paginated; the chat endpoint only sorts on time
export const createChatColumns = (): ColumnDef<PlayerChatEntry>[] => [
  {
    accessorKey: "createdAt",
    header: sortableHeader("Time"),
    // Paginated responses aren't date-revived
    cell: ({ row }) => formatDate(new Date(row.original.createdAt)),
  },
  {
    accessorKey: "serverName",
    header: "Server",
    cell: ({ row }) => (
      <ServerLink id={row.original.serverId} name={row.original.serverName} />
    ),
  },
  {
    accessorKey: "nickName",
    header: "Nickname",
    cell: ({ row }) => <TmText text={row.original.nickName} />,
  },
  {
    accessorKey: "message",
    header: "Message",
    size: 256,
    cell: ({ row }) => <ChatMessageText entry={row.original} />,
  },
];
