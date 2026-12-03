"use client";

import Modal from "@/components/modals/modal";
import { DataTable } from "@/components/table/data-table";
import { Button } from "@/components/ui/button";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { useServerSnapshots } from "@/hooks/use-server-snapshots";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import { IconCamera, IconGitCompare } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { MAX_AUTO_SNAPSHOTS } from "@tmcontrolpanel/shared";
import { useCallback, useMemo } from "react";
import CompareSnapshotsModal from "./compare-snapshots-modal";
import CreateSnapshotModal from "./create-snapshot-modal";
import { createSnapshotColumns } from "./snapshot-columns";

export function SnapshotsPanel({ serverId }: { serverId: string }) {
  const query = useServerSnapshots(serverId);
  const queryClient = useQueryClient();
  useQueryErrorToast(query.error, "Failed to fetch snapshots");

  // The prefix also covers the cached diffs
  const refetch = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.serverSnapshots(serverId),
    });
  }, [queryClient, serverId]);

  const columns = useMemo(
    () => createSnapshotColumns(serverId, refetch),
    [serverId, refetch],
  );

  if (query.error && !query.data) {
    return (
      <span>Failed to load snapshots: {getErrorMessage(query.error)}</span>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Passwords are not stored in snapshots. One is taken automatically before
        bulk map changes, match settings loads and restores (
        {MAX_AUTO_SNAPSHOTS} automatic ones are kept).
      </p>
      <DataTable
        columns={columns}
        data={query.data ?? []}
        isLoading={query.isPending}
        getRowId={(snapshot) => snapshot.id}
        pagination
        actions={
          <div className="flex gap-2">
            <Modal>
              <CompareSnapshotsModal serverId={serverId} />
              <Button variant="outline" collapse="sm">
                <IconGitCompare />
                Compare
              </Button>
            </Modal>
            <Modal closeOnBackdropClick={false}>
              <CreateSnapshotModal serverId={serverId} onSubmit={refetch} />
              <Button collapse="sm">
                <IconCamera />
                Take snapshot
              </Button>
            </Modal>
          </div>
        }
      />
    </div>
  );
}
