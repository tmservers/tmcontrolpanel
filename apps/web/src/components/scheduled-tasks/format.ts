import type { ScheduledTaskRow } from "@/services/database/scheduled-tasks";
import type { ScheduledTaskType } from "@tmcontrolpanel/shared";

export const SCHEDULED_TASK_TYPE_LABELS: Record<ScheduledTaskType, string> = {
  restartMap: "Restart map",
  loadMatchSettings: "Load match settings",
  saveMatchSettings: "Save match settings",
  chatMessage: "Send chat message",
};

export const formatRunDate = (date: Date) =>
  `${date.toLocaleDateString()} ${date.toLocaleTimeString()}`;

export function actionSummary(task: ScheduledTaskRow) {
  const value = task.params.filename ?? task.params.message;
  return typeof value === "string" ? value : "";
}

export function scheduleSummary(schedule: ScheduledTaskRow["schedule"]) {
  if (!schedule) return "Invalid schedule";
  if (schedule.kind === "cron") return schedule.cron;
  return schedule.minutes === 1
    ? "Every minute"
    : `Every ${schedule.minutes} min`;
}
