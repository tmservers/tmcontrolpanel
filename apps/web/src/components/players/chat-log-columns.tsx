"use client";

import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { parseTmTags } from "@/lib/tmtags";
import type { ChatMessage } from "@/services/database/chat-messages";
import { ColumnDef } from "@tanstack/react-table";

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
      <span
        dangerouslySetInnerHTML={{
          __html: parseTmTags(row.original.nickName),
        }}
      />
    ),
  },
  {
    accessorKey: "login",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Login"} />
    ),
  },
  {
    accessorKey: "message",
    header: "Message",
    enableSorting: false,
    size: 256,
    cell: ({ row }) => (
      <p className="whitespace-pre-wrap wrap-anywhere">
        {row.original.message}
      </p>
    ),
  },
];
