"use client";

import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { parseTmTags, stripTmLinks } from "@/lib/tmtags";
import type { ChatMessage } from "@/services/database/chat-messages";
import { ColumnDef } from "@tanstack/react-table";
import { ChatMessageText } from "./chat-message-text";
import { PlayerProfileLink } from "./player-profile-link";

export const createColumns = (): ColumnDef<ChatMessage>[] => [
  {
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Time"} />
    ),
    cell: ({ row }) => {
      const date = row.original.createdAt;
      return (
        <span>
          {date.toLocaleDateString()} {date.toLocaleTimeString()}
        </span>
      );
    },
  },
  {
    accessorKey: "nickName",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Nickname"} />
    ),
    cell: ({ row }) => (
      <PlayerProfileLink login={row.original.login}>
        <span
          dangerouslySetInnerHTML={{
            __html: parseTmTags(stripTmLinks(row.original.nickName)),
          }}
        />
      </PlayerProfileLink>
    ),
  },
  {
    accessorKey: "login",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Login"} />
    ),
    cell: ({ row }) => <span>{row.original.login}</span>,
  },
  {
    accessorKey: "message",
    header: "Message",
    enableSorting: false,
    size: 256,
    cell: ({ row }) => <ChatMessageText entry={row.original} />,
  },
];
