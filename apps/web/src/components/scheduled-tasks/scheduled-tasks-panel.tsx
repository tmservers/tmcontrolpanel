"use client";

import Modal from "@/components/modals/modal";
import ScheduledTaskModal from "@/components/modals/scheduled-tasks/scheduled-task";
import { DataTable } from "@/components/table/data-table";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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

  let content: React.ReactNode;
  // A failed background refresh keeps showing the last list
  if (query.error && !query.data) {
    content = (
      <div className="flex flex-col items-start gap-2">
        <p className="text-sm text-destructive">
          Failed to load scheduled tasks: {getErrorMessage(query.error)}
        </p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    );
  } else if (query.data?.length === 0) {
    content = (
      <div className="flex flex-col items-center gap-3 py-6">
        <p className="text-sm text-muted-foreground">No scheduled tasks yet.</p>
        <CreateButton serverId={serverId} />
      </div>
    );
  } else {
    content = (
      <DataTable<ScheduledTaskRow, unknown>
        columns={columns}
        data={query.data ?? []}
        isLoading={query.isPending}
        getRowId={(task) => task.id}
        actions={<CreateButton serverId={serverId} />}
      />
    );
  }

  return (
    <Card className="gap-4 py-6">
      <CardHeader>
        <CardTitle>Scheduled tasks</CardTitle>
        <CardDescription>
          Tasks run in the GBX service. A run that is more than 5 minutes late
          is skipped and marked as missed, and each run is recorded in the audit
          log.
        </CardDescription>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}
