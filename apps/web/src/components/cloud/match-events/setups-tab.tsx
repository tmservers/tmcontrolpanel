"use client";

import { deleteMatchSetup } from "@/actions/cloud/match-events";
import ConfirmModal from "@/components/modals/confirm-modal";
import { DataTable } from "@/components/table/data-table";
import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { Card } from "@/components/ui/card";
import { IconButton } from "@/components/ui/hint";
import { queryKeys } from "@/lib/api-client/query";
import { parseTmTags } from "@/lib/tmtags";
import { formatBytes, getErrorMessage } from "@/lib/utils";
import type { MatchSetupRow } from "@/services/cloud/match-events";
import { IconTrash } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { listThemePresets } from "@tmcontrolpanel/shared";
import { useMemo, useState } from "react";
import { toast } from "sonner";

export default function SetupsTab({
  projectId,
  setups,
  canManage,
}: {
  projectId: string;
  setups: MatchSetupRow[];
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const [toDelete, setToDelete] = useState<MatchSetupRow | null>(null);

  async function remove(setup: MatchSetupRow) {
    try {
      const { error } = await deleteMatchSetup(projectId, setup.id);
      if (error) throw new Error(error);
      toast.success("Setup deleted");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.cloud.matchEvents(projectId),
      });
    } catch (error) {
      toast.error("Failed to delete setup", {
        description: getErrorMessage(error),
      });
    }
  }

  const columns = useMemo<ColumnDef<MatchSetupRow>[]>(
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
      { accessorKey: "sourceName", header: () => <span>Source server</span> },
      {
        accessorKey: "script",
        header: () => <span>Mode script</span>,
        cell: ({ row }) => row.original.script || "-",
      },
      {
        id: "maps",
        header: () => <span>Maps</span>,
        cell: ({ row }) =>
          row.original.maps.length === 0 ? (
            "0"
          ) : (
            <details>
              <summary className="cursor-pointer">
                {row.original.maps.length}
              </summary>
              <ul className="mt-1 max-w-64 list-disc pl-4 text-xs">
                {row.original.maps.map((map, index) => (
                  <li
                    key={index}
                    className="truncate"
                    dangerouslySetInnerHTML={{ __html: parseTmTags(map) }}
                  />
                ))}
              </ul>
            </details>
          ),
      },
      {
        accessorKey: "theme",
        header: () => <span>Plugin theme</span>,
        cell: ({ row }) =>
          listThemePresets().find((p) => p.id === row.original.theme)?.name ??
          "-",
      },
      { accessorKey: "guests", header: () => <span>Guests</span> },
      {
        id: "files",
        header: () => <span>Files</span>,
        cell: ({ row }) =>
          `${row.original.files} · ${formatBytes(row.original.bytes)}`,
      },
      {
        accessorKey: "createdAt",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Created" />
        ),
        cell: ({ row }) => row.original.createdAt.toLocaleString(),
      },
      {
        id: "actions",
        cell: ({ row }) =>
          canManage && (
            <div className="flex justify-end">
              <IconButton
                label="Delete setup"
                delay={600}
                variant="ghost"
                size="icon"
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
        A setup is a copy of a server&apos;s maps, scripts, settings, plugin
        theme and guest list. Match servers start from it.
      </p>
      {setups.length === 0 ? (
        <Card className="p-4 text-sm text-muted-foreground">
          No setups yet.{canManage && " Save one from a server you administer."}
        </Card>
      ) : (
        <DataTable columns={columns} data={setups} getRowId={(s) => s.id} />
      )}
      {toDelete && (
        <ConfirmModal
          isOpen
          onClose={() => setToDelete(null)}
          onConfirm={() => remove(toDelete)}
          title="Delete setup"
          description={`Delete ${toDelete.name}? Planned events can't use it anymore. A setup that planned or running events use can't be deleted.`}
          confirmText="Delete"
          cancelText="Cancel"
        />
      )}
    </div>
  );
}
