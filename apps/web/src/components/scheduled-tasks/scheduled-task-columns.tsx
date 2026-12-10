"use client";

import {
  deleteScheduledTask,
  runScheduledTaskNow,
  setScheduledTaskEnabled,
} from "@/actions/database/scheduled-tasks";
import ConfirmModal from "@/components/modals/confirm-modal";
import Modal from "@/components/modals/modal";
import ScheduledTaskModal from "@/components/modals/scheduled-tasks/scheduled-task";
import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Hint, IconButton } from "@/components/ui/hint";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import type { ScheduledTaskRow } from "@/services/database/scheduled-tasks";
import { ServerError, ServerResponse } from "@/types/responses";
import { useQueryClient } from "@tanstack/react-query";
import { ColumnDef } from "@tanstack/react-table";
import type { ScheduledTaskStatus } from "@tmcontrolpanel/shared";
import { MoreHorizontal } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  actionSummary,
  formatRunDate,
  SCHEDULED_TASK_TYPE_LABELS,
  scheduleSummary,
} from "./format";

const STATUS_BADGES = {
  success: { label: "Success", variant: "default" },
  failed: { label: "Failed", variant: "destructive" },
  missed: { label: "Missed", variant: "outline" },
} as const satisfies Record<ScheduledTaskStatus, unknown>;

// Runs a write, reports the outcome and keeps pending until the list is fresh
function useTaskWrite(serverId: string) {
  const queryClient = useQueryClient();
  const [isPending, startTransition] = useTransition();

  const write = (
    action: () => Promise<ServerResponse<unknown>>,
    success: string,
    failure: string,
  ) =>
    startTransition(async () => {
      try {
        const { error } = await action();
        if (error) throw new ServerError(error, "ScheduledTaskError");
        toast.success(success);
        await queryClient.invalidateQueries({
          queryKey: queryKeys.scheduledTasks(serverId),
        });
      } catch (error) {
        toast.error(failure, { description: getErrorMessage(error) });
      }
    });

  return { isPending, write };
}

function EnabledSwitch({
  serverId,
  task,
}: {
  serverId: string;
  task: ScheduledTaskRow;
}) {
  const { isPending, write } = useTaskWrite(serverId);

  return (
    <Switch
      aria-label={`Enable ${task.name}`}
      checked={task.enabled}
      disabled={isPending}
      onCheckedChange={(enabled) =>
        write(
          () => setScheduledTaskEnabled(serverId, task.id, enabled),
          enabled ? "Task enabled" : "Task disabled",
          "Failed to update task",
        )
      }
    />
  );
}

function LastRun({ task }: { task: ScheduledTaskRow }) {
  if (!task.lastRunAt && !task.lastStatus) {
    return <span className="text-muted-foreground">Never</span>;
  }
  const status = task.lastStatus ? STATUS_BADGES[task.lastStatus] : null;

  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex items-center gap-2">
        {status && <Badge variant={status.variant}>{status.label}</Badge>}
        {task.lastRunAt && <span>{formatRunDate(task.lastRunAt)}</span>}
      </div>
      {task.lastError && (
        <Tooltip>
          <TooltipTrigger asChild openOnTap>
            <button
              type="button"
              className="max-w-56 truncate text-left text-xs text-muted-foreground"
            >
              {task.lastError}
            </button>
          </TooltipTrigger>
          <TooltipContent className="max-w-80 break-words">
            {task.lastError}
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}

function RowActions({
  serverId,
  task,
}: {
  serverId: string;
  task: ScheduledTaskRow;
}) {
  const { isPending, write } = useTaskWrite(serverId);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            label="Task actions"
            delay={600}
            className="h-8 w-8 p-0"
            disabled={isPending}
            disabledReason="Saving changes"
          >
            <MoreHorizontal className="h-4 w-4" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setIsEditOpen(true)}>
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!task.enabled}
            onClick={() =>
              write(
                () => runScheduledTaskNow(serverId, task.id),
                "Task queued to run",
                "Failed to run task",
              )
            }
          >
            Run now
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setIsDeleteOpen(true)}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmModal
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={() =>
          write(
            () => deleteScheduledTask(serverId, task.id),
            "Task deleted",
            "Failed to delete task",
          )
        }
        title="Delete scheduled task"
        description={`${task.name} will no longer run. This cannot be undone.`}
        confirmText="Delete"
        cancelText="Cancel"
      />

      <Modal
        isOpen={isEditOpen}
        setIsOpen={setIsEditOpen}
        closeOnBackdropClick={false}
      >
        <ScheduledTaskModal serverId={serverId} data={task} />
      </Modal>
    </div>
  );
}

export const createScheduledTaskColumns = (
  serverId: string,
): ColumnDef<ScheduledTaskRow>[] => [
  {
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Name" />
    ),
  },
  {
    id: "action",
    header: "Action",
    cell: ({ row }) => {
      const summary = actionSummary(row.original);
      return (
        <div className="flex flex-col">
          <span>{SCHEDULED_TASK_TYPE_LABELS[row.original.type]}</span>
          {summary && (
            <Hint label={summary}>
              <span className="max-w-56 truncate text-xs text-muted-foreground">
                {summary}
              </span>
            </Hint>
          )}
        </div>
      );
    },
  },
  {
    id: "schedule",
    header: "Schedule",
    cell: ({ row }) => {
      const { schedule } = row.original;
      return (
        <div className="flex flex-col">
          <span className={schedule?.kind === "cron" ? "font-mono" : undefined}>
            {scheduleSummary(schedule)}
          </span>
          {schedule?.kind === "cron" && (
            <span className="text-xs text-muted-foreground">
              {schedule.timezone}
            </span>
          )}
        </div>
      );
    },
  },
  {
    accessorKey: "enabled",
    header: "Enabled",
    cell: ({ row }) => (
      <EnabledSwitch serverId={serverId} task={row.original} />
    ),
  },
  {
    accessorKey: "nextRunAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Next run" />
    ),
    cell: ({ row }) => {
      const { enabled, nextRunAt } = row.original;
      return enabled && nextRunAt ? (
        formatRunDate(nextRunAt)
      ) : (
        <span className="text-muted-foreground">Not scheduled</span>
      );
    },
  },
  {
    accessorKey: "lastRunAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Last run" />
    ),
    cell: ({ row }) => <LastRun task={row.original} />,
  },
  {
    id: "actions",
    cell: ({ row }) => <RowActions serverId={serverId} task={row.original} />,
  },
];
