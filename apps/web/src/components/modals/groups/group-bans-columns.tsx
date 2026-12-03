"use client";

import { removeGroupBan } from "@/actions/database/group-bans";
import ConfirmModal from "@/components/modals/confirm-modal";
import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { TmText } from "@/components/tm-text";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { getErrorMessage } from "@/lib/utils";
import type { GroupBan } from "@/services/database/group-bans";
import { ServerError } from "@/types/responses";
import { ColumnDef } from "@tanstack/react-table";
import { useState, useTransition } from "react";
import { toast } from "sonner";

const formatDate = (date: Date) =>
  `${date.toLocaleDateString()} ${date.toLocaleTimeString()}`;

function UnbanButton({
  groupId,
  ban,
  refetch,
}: {
  groupId: string;
  ban: GroupBan;
  refetch: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleUnban = () => {
    startTransition(async () => {
      try {
        const { error } = await removeGroupBan(groupId, ban.id);
        if (error) {
          throw new ServerError(error, "RemoveGroupBanError");
        }
        refetch();
        toast.success("Player successfully unbanned");
      } catch (error) {
        toast.error("Error unbanning player", {
          description: getErrorMessage(error),
        });
      }
    });
  };

  return (
    <div className="flex justify-end">
      <Button
        variant="outline"
        disabled={isPending}
        onClick={() => setIsOpen(true)}
      >
        Unban
      </Button>
      <ConfirmModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        onConfirm={handleUnban}
        title="Unban player"
        description={`Are you sure you want to unban ${ban.login}?`}
        confirmText="Unban"
        cancelText="Cancel"
      />
    </div>
  );
}

export const createColumns = (
  refetch: () => void,
  groupId: string,
): ColumnDef<GroupBan>[] => [
  {
    accessorKey: "nickName",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Player"} />
    ),
    cell: ({ row }) => (
      <TmText text={row.original.nickName || row.original.login} />
    ),
  },
  {
    accessorKey: "login",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Login"} />
    ),
  },
  {
    accessorKey: "reason",
    enableSorting: false,
    header: "Reason",
    cell: ({ row }) => (
      <Hint label={row.original.reason}>
        <span>{row.original.reason || "—"}</span>
      </Hint>
    ),
  },
  {
    accessorKey: "expiresAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Expires"} />
    ),
    cell: ({ row }) => {
      const date = row.original.expiresAt;
      if (!date) return <span>Never</span>;
      if (date.getTime() <= Date.now()) {
        return (
          <Hint label={formatDate(date)}>
            <span className="text-muted-foreground">Expired</span>
          </Hint>
        );
      }
      return <span>{formatDate(date)}</span>;
    },
  },
  {
    id: "bannedBy",
    enableSorting: false,
    header: "Banned by",
    cell: ({ row }) => {
      const bannedBy = row.original.bannedBy;
      return bannedBy ? <TmText text={bannedBy.nickName} /> : <span>—</span>;
    },
  },
  {
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Banned at"} />
    ),
    cell: ({ row }) => <span>{formatDate(row.original.createdAt)}</span>,
  },
  {
    id: "actions",
    cell: ({ row }) => (
      <UnbanButton groupId={groupId} ban={row.original} refetch={refetch} />
    ),
  },
];
