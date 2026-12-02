"use client";

import {
  createScheduledTask,
  updateScheduledTask,
} from "@/actions/database/scheduled-tasks";
import FormElement from "@/components/form/form-element";
import {
  formatRunDate,
  SCHEDULED_TASK_TYPE_LABELS,
} from "@/components/scheduled-tasks/format";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { InfoHint } from "@/components/ui/hint";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import type { ScheduledTaskRow } from "@/services/database/scheduled-tasks";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconDeviceFloppy, IconPlus } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  MAX_INTERVAL_MINUTES,
  nextOccurrence,
  SCHEDULED_TASK_TYPES,
  scheduledTaskScheduleSchema,
} from "@tmcontrolpanel/shared";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import {
  scheduledTaskFormDefaults,
  ScheduledTaskFormSchema,
  ScheduledTaskFormValues,
  toAction,
  toSchedule,
} from "./scheduled-task-schema";

function NextRunPreview() {
  const [kind, cron, timezone, minutes] = useWatch<
    ScheduledTaskFormValues,
    ["kind", "cron", "timezone", "minutes"]
  >({ name: ["kind", "cron", "timezone", "minutes"] });
  const schedule = scheduledTaskScheduleSchema.safeParse(
    toSchedule({ kind, cron, timezone, minutes }),
  );

  let preview = "Enter a valid schedule to see it";
  if (schedule.success) {
    const next = nextOccurrence(schedule.data, new Date());
    preview = next
      ? `${formatRunDate(next)} (your local time)`
      : "This schedule never runs";
  }

  return (
    <p className="text-sm text-muted-foreground" aria-live="polite">
      Next run: {preview}
    </p>
  );
}

export default function ScheduledTaskForm({
  serverId,
  task,
  callback,
}: {
  serverId: string;
  task?: ScheduledTaskRow;
  callback: () => void;
}) {
  const queryClient = useQueryClient();
  const form = useForm<ScheduledTaskFormValues>({
    resolver: zodResolver(ScheduledTaskFormSchema),
    defaultValues: scheduledTaskFormDefaults(task),
  });
  const type = useWatch({ control: form.control, name: "type" });
  const kind = useWatch({ control: form.control, name: "kind" });

  async function onSubmit(values: ScheduledTaskFormValues) {
    try {
      const input = {
        name: values.name,
        action: toAction(values),
        schedule: toSchedule(values),
        enabled: values.enabled,
      };
      const { error } = task
        ? await updateScheduledTask(serverId, task.id, input)
        : await createScheduledTask(serverId, input);
      if (error) throw new ServerError(error, "SaveScheduledTaskError");
      toast.success(task ? "Scheduled task saved" : "Scheduled task created");
      void queryClient.invalidateQueries({
        queryKey: queryKeys.scheduledTasks(serverId),
      });
      callback();
    } catch (error) {
      toast.error("Failed to save scheduled task", {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-4"
      >
        <FormElement
          name="name"
          label="Name"
          placeholder="Nightly restart"
          rootClassName="max-w-none"
          isRequired
        />
        <FormElement
          name="type"
          label="Action"
          type="select"
          rootClassName="max-w-none"
          options={SCHEDULED_TASK_TYPES.map((value) => ({
            label: SCHEDULED_TASK_TYPE_LABELS[value],
            value,
          }))}
        />

        {(type === "loadMatchSettings" || type === "saveMatchSettings") && (
          <FormElement
            name="filename"
            label="Filename"
            description={
              type === "saveMatchSettings"
                ? "Relative to the Maps folder. {date} and {time} are filled in (UTC) when the export runs."
                : "Relative to the Maps folder."
            }
            placeholder={
              type === "saveMatchSettings"
                ? "MatchSettings/backup-{date}-{time}.txt"
                : "MatchSettings/default.txt"
            }
            rootClassName="max-w-none"
            isRequired
          />
        )}

        {type === "chatMessage" && (
          <FormField
            control={form.control}
            name="message"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Message</FormLabel>
                <FormControl>
                  <Textarea maxLength={500} rows={3} {...field} />
                </FormControl>
                <FormMessage className="text-xs" />
              </FormItem>
            )}
          />
        )}

        <FormField
          control={form.control}
          name="kind"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                Schedule
                <InfoHint
                  text="Cron runs at fixed times; interval repeats after a set number of minutes."
                  label="About schedule type"
                />
              </FormLabel>
              <FormControl>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={field.value}
                  onValueChange={(value) => value && field.onChange(value)}
                >
                  <ToggleGroupItem value="cron">Cron</ToggleGroupItem>
                  <ToggleGroupItem value="interval">Interval</ToggleGroupItem>
                </ToggleGroup>
              </FormControl>
            </FormItem>
          )}
        />

        {kind === "cron" ? (
          <>
            <FormElement
              key="cron"
              name="cron"
              label="Cron expression"
              description="Minute, hour, day of month, month, day of week. 0 4 * * * runs daily at 04:00."
              placeholder="0 4 * * *"
              className="font-mono"
              rootClassName="max-w-none"
              isRequired
            />
            <FormElement
              key="timezone"
              name="timezone"
              tooltip="The timezone the cron expression is evaluated in (IANA name)."
              label="Timezone"
              placeholder="Europe/Amsterdam"
              rootClassName="max-w-none"
              isRequired
            />
          </>
        ) : (
          <FormElement
            key="minutes"
            name="minutes"
            tooltip="Runs the task again every this many minutes after the previous run."
            label="Interval in minutes"
            type="number"
            min={1}
            max={MAX_INTERVAL_MINUTES}
            step={1}
            rootClassName="max-w-none"
            isRequired
          />
        )}

        <NextRunPreview />

        <FormElement name="enabled" type="checkbox" placeholder="Enabled" />

        <Button
          type="submit"
          className="w-full mt-2"
          disabled={form.formState.isSubmitting}
        >
          {task ? <IconDeviceFloppy /> : <IconPlus />}
          {task ? "Save task" : "Create task"}
        </Button>
      </form>
    </Form>
  );
}
