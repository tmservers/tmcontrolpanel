"use client";

import { deleteMatchLogin } from "@/actions/cloud/match-events";
import ConfirmModal from "@/components/modals/confirm-modal";
import { DataTable } from "@/components/table/data-table";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { IconButton } from "@/components/ui/hint";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import type { MatchEventsOverview } from "@/services/cloud/match-events";
import { IconTrash } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { toast } from "sonner";

type Login = MatchEventsOverview["logins"][number];

export default function LoginsTab({
  projectId,
  logins,
  canManage,
}: {
  projectId: string;
  logins: Login[];
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const [toDelete, setToDelete] = useState<Login | null>(null);

  async function remove(login: Login) {
    try {
      const { error } = await deleteMatchLogin(projectId, login.id);
      if (error) throw new Error(error);
      toast.success("Server login deleted");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.cloud.matchEvents(projectId),
      });
    } catch (error) {
      toast.error("Failed to delete server login", {
        description: getErrorMessage(error),
      });
    }
  }

  const columns = useMemo<ColumnDef<Login>[]>(
    () => [
      { accessorKey: "login", header: () => <span>Login</span> },
      {
        id: "inUse",
        header: () => <span>In use</span>,
        cell: ({ row }) =>
          row.original.inUse ? (
            <Badge variant="secondary">In use</Badge>
          ) : (
            <span className="text-muted-foreground">Free</span>
          ),
      },
      {
        id: "actions",
        cell: ({ row }) =>
          canManage && (
            <div className="flex justify-end">
              <IconButton
                label={
                  row.original.inUse
                    ? "In use by an event"
                    : "Delete server login"
                }
                delay={600}
                variant="ghost"
                size="icon"
                disabled={row.original.inUse}
                onClick={() => setToDelete(row.original)}
              >
                <IconTrash />
              </IconButton>
            </div>
          ),
      },
    ],
    [canManage],
  );

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        Every match server that runs at the same time needs its own dedicated
        server login from the Trackmania player page.
      </p>
      {logins.length === 0 ? (
        <Card className="p-4 text-sm text-muted-foreground">
          No server logins yet.
        </Card>
      ) : (
        <DataTable columns={columns} data={logins} getRowId={(l) => l.id} />
      )}
      {toDelete && (
        <ConfirmModal
          isOpen
          onClose={() => setToDelete(null)}
          onConfirm={() => remove(toDelete)}
          title="Delete server login"
          description={`Delete ${toDelete.login}? Events that used it keep their history.`}
          confirmText="Delete"
          cancelText="Cancel"
        />
      )}
    </div>
  );
}
