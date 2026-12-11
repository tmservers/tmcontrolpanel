import type { ScheduledTaskInput } from "@/actions/database/server-only/scheduled-tasks";
import type { ScheduledTaskRow } from "@/services/database/scheduled-tasks";
import {
  MAX_INTERVAL_MINUTES,
  SCHEDULED_TASK_TYPES,
  scheduledTaskActionSchema,
  scheduledTaskScheduleSchema,
} from "@tmcontrolpanel/shared";
import { z } from "zod";

const fields = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  type: z.enum(SCHEDULED_TASK_TYPES),
  filename: z.string(),
  message: z.string(),
  kind: z.enum(["cron", "interval"]),
  cron: z.string(),
  timezone: z.string(),
  minutes: z.union([z.number(), z.literal("")]),
  enabled: z.boolean(),
});

export type ScheduledTaskFormValues = z.infer<typeof fields>;

export function toAction(
  values: ScheduledTaskFormValues,
): ScheduledTaskInput["action"] {
  switch (values.type) {
    case "restartMap":
      return { type: values.type, params: {} };
    case "chatMessage":
      return { type: values.type, params: { message: values.message } };
    case "loadMatchSettings":
    case "saveMatchSettings":
      return { type: values.type, params: { filename: values.filename } };
  }
}

export function toSchedule(
  values: Pick<
    ScheduledTaskFormValues,
    "kind" | "cron" | "timezone" | "minutes"
  >,
): ScheduledTaskInput["schedule"] {
  return values.kind === "cron"
    ? { kind: "cron", cron: values.cron, timezone: values.timezone }
    : { kind: "interval", minutes: Number(values.minutes) };
}

// Only the fields of the chosen action and schedule kind are validated
export const ScheduledTaskFormSchema = fields.superRefine((values, ctx) => {
  const action = scheduledTaskActionSchema.safeParse(toAction(values));
  if (!action.success) {
    const field = values.type === "chatMessage" ? "message" : "filename";
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [field],
      message: values[field].trim()
        ? action.error.issues[0].message
        : `${field === "message" ? "Message" : "Filename"} is required`,
    });
  }

  const schedule = scheduledTaskScheduleSchema.safeParse(toSchedule(values));
  if (!schedule.success) {
    for (const issue of schedule.error.issues) {
      const field = issue.path[0];
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [field],
        message:
          field === "minutes"
            ? `Enter a whole number from 1 to ${MAX_INTERVAL_MINUTES}`
            : issue.message,
      });
    }
  }
});

export function scheduledTaskFormDefaults(
  task?: ScheduledTaskRow,
): ScheduledTaskFormValues {
  const schedule = task?.schedule;
  const param = (key: string) => {
    const value = task?.params[key];
    return typeof value === "string" ? value : "";
  };

  return {
    name: task?.name ?? "",
    type: task?.type ?? "restartMap",
    filename: param("filename"),
    message: param("message"),
    kind: schedule?.kind ?? "cron",
    cron: schedule?.kind === "cron" ? schedule.cron : "0 4 * * *",
    timezone:
      schedule?.kind === "cron"
        ? schedule.timezone
        : Intl.DateTimeFormat().resolvedOptions().timeZone,
    minutes: schedule?.kind === "interval" ? schedule.minutes : 60,
    enabled: task?.enabled ?? true,
  };
}
