"use client";

import Modal from "@/components/modals/modal";
import ScheduledTaskModal from "@/components/modals/scheduled-tasks/scheduled-task";
import { DataTable } from "@/components/table/data-table";
import { Button } from "@/components/ui/button";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { useScheduledTasks } from "@/hooks/use-scheduled-tasks";
import { getErrorMessage } from "@/lib/utils";
import type { ScheduledTaskRow } from "@/services/database/scheduled-tasks";
import { IconPlus } from "@tabler/icons-react";
import { useMemo } from "react";
import { createScheduledTaskColumns } from "./scheduled-task-columns";

function CreateButton({ serverId }: { serverId: string }) {
  return (
    <Modal closeOnBackdropClick={false}>
      <ScheduledTaskModal serverId={serverId} />
      <Button collapse="sm">
        <IconPlus />
        Create task
      </Button>
    </Modal>
  );
}

export default function ScheduledTasksPanel({
  serverId,
}: {
  serverId: string;
}) {
  const query = useScheduledTasks(serverId);
  useQueryErrorToast(query.error, "Failed to fetch scheduled tasks");
  const columns = useMemo(
    () => createScheduledTaskColumns(serverId),
    [serverId],
  );

  // A failed background refresh keeps showing the last list
  if (query.error && !query.data) {
    return (
      <span>
        Failed to load scheduled tasks: {getErrorMessage(query.error)}
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">Scheduled tasks</h2>
      <p className="text-sm text-muted-foreground">
        Tasks run in the GBX service. A run that is more than 5 minutes late is
        skipped and marked as missed, and each run is recorded in the audit log.
      </p>
      <DataTable<ScheduledTaskRow, unknown>
        columns={columns}
        data={query.data ?? []}
        isLoading={query.isPending}
        getRowId={(task) => task.id}
        actions={<CreateButton serverId={serverId} />}
      />
    </div>
  );
}
