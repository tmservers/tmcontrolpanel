"use client";

import { ModalContent } from "@/components/modals/modal";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import ScheduledTaskForm from "@/forms/scheduled-tasks/scheduled-task-form";
import type { ScheduledTaskRow } from "@/services/database/scheduled-tasks";
import { DefaultModalProps } from "../default-props";

// Creates a task, or edits the one passed as data
export default function ScheduledTaskModal({
  serverId,
  data: task,
  closeModal,
}: DefaultModalProps<ScheduledTaskRow>) {
  if (!serverId) return null;

  return (
    <ModalContent>
      <DialogHeader className="pr-6">
        <DialogTitle>
          {task ? "Edit scheduled task" : "Create scheduled task"}
        </DialogTitle>
      </DialogHeader>
      <ScheduledTaskForm
        serverId={serverId}
        task={task}
        callback={() => closeModal?.()}
      />
    </ModalContent>
  );
}
