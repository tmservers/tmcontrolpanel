/* eslint-disable react-hooks/rules-of-hooks */
"use client";

import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/hint";
import { parseTmTags } from "@/lib/tmtags";
import { ColumnDef } from "@tanstack/react-table";
import { Maps } from "@tmcontrolpanel/db";
import { MoreHorizontal } from "lucide-react";
import { useTransition } from "react";

export const createColumns = (
  onAddMap: (map: Maps) => void,
): ColumnDef<Maps>[] => [
  {
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Map Name"} />
    ),
    cell: ({ row }) => (
      <span
        dangerouslySetInnerHTML={{ __html: parseTmTags(row.getValue("name")) }}
      />
    ),
  },
  {
    accessorKey: "authorNickname",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Author"} />
    ),
    cell: ({ row }) => (
      <span
        dangerouslySetInnerHTML={{
          __html: parseTmTags(row.getValue("authorNickname")),
        }}
      />
    ),
  },
  {
    accessorKey: "uid",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"UID"} />
    ),
  },
  {
    id: "actions",
    cell: ({ row }) => {
      const map = row.original;
      const [_, startTransition] = useTransition();

      const handleAddMap = () => {
        startTransition(() => {
          onAddMap(map);
        });
      };

      return (
        <div className="flex justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton
                label="Actions"
                delay={600}
                variant="ghost"
                className="h-8 w-8 p-0"
              >
                <MoreHorizontal className="h-4 w-4" />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleAddMap}>
                Add map to jukebox
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      );
    },
  },
];
