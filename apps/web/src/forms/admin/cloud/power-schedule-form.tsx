"use client";

import { saveCloudPowerSchedule } from "@/actions/cloud/power";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { IconButton } from "@/components/ui/hint";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { queryKeys } from "@/lib/api-client/query";
import {
  cloudPowerScheduleSchema,
  MIN_IDLE_STOP_MINUTES,
  type CloudPowerScheduleInput,
} from "@/lib/cloud/power-schedule";
import { getErrorMessage } from "@/lib/utils";
import type { CloudPowerSchedule } from "@/services/cloud/power";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  IconDeviceFloppy,
  IconLoader2,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";

// Index matches Date.getDay(), so Sunday comes first
const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const MAX_WINDOWS = 28;

// A never-configured schedule starts in the browser's time zone
function initialTimezone({ configured, timezone }: CloudPowerSchedule) {
  return configured
    ? timezone
    : Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// UTC and the current value are not always part of the supported list
function timezoneOptions(current: string) {
  const supported = Intl.supportedValuesOf?.("timeZone");
  if (!supported) return undefined;
  return [...new Set([current, "UTC", ...supported])]
    .sort()
    .map((zone) => ({ label: zone, value: zone }));
}

export default function PowerScheduleForm({
  projectId,
  serverId,
  schedule,
  callback,
}: {
  projectId: string;
  serverId: string;
  schedule: CloudPowerSchedule;
  callback?: () => void;
}) {
  const queryClient = useQueryClient();
  const timezone = initialTimezone(schedule);
  const timezones = timezoneOptions(timezone);

  const form = useForm<CloudPowerScheduleInput>({
    resolver: zodResolver(cloudPowerScheduleSchema),
    defaultValues: {
      // Opening the form for a new schedule means the admin wants one
      enabled: schedule.configured ? schedule.enabled : true,
      timezone,
      windows: schedule.windows,
      idleStopMinutes: schedule.idleStopMinutes,
    },
  });
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "windows",
  });

  async function onSubmit(values: CloudPowerScheduleInput) {
    try {
      const { error } = await saveCloudPowerSchedule(
        projectId,
        serverId,
        values,
      );
      if (error) throw new Error(error);
      toast.success("Schedule saved");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.cloud.powerSchedule(projectId, serverId),
      });
      callback?.();
    } catch (error) {
      toast.error("Failed to save schedule", {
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
        <FormElement name="enabled" type="switch" placeholder="Enabled" />

        <FormElement
          name="timezone"
          label="Time zone"
          type={timezones ? "select" : "text"}
          options={timezones}
          placeholder="Europe/Amsterdam"
          rootClassName="max-w-full"
        />

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Windows</legend>
          {fields.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No windows. The machine is not started or stopped on a schedule.
            </p>
          )}
          {fields.map((item, index) => (
            <div
              key={item.id}
              className="grid grid-cols-[1fr_1fr_auto] items-start gap-2 sm:grid-cols-[1.4fr_1fr_1fr_auto]"
            >
              <FormField
                control={form.control}
                name={`windows.${index}.day`}
                render={({ field }) => (
                  <FormItem className="col-span-3 sm:col-span-1">
                    <FormLabel>Day</FormLabel>
                    <Select
                      value={String(field.value)}
                      onValueChange={(value) => field.onChange(Number(value))}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="z-9999">
                        {DAYS.map((day, value) => (
                          <SelectItem key={day} value={String(value)}>
                            {day}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />
              <FormElement
                name={`windows.${index}.start`}
                label="Start"
                type="time"
              />
              <FormElement
                name={`windows.${index}.stop`}
                label="Stop"
                type="time"
              />
              <IconButton
                label="Remove window"
                delay={600}
                type="button"
                variant="destructive"
                size="icon"
                className="mt-6"
                onClick={() => remove(index)}
              >
                <IconTrash />
              </IconButton>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            A stop time at or before the start time ends the next day.
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={fields.length >= MAX_WINDOWS}
            onClick={() => append({ day: 1, start: "18:00", stop: "23:00" })}
          >
            <IconPlus />
            Add window
          </Button>
        </fieldset>

        <FormElement
          name="idleStopMinutes"
          label="Idle auto-stop (minutes)"
          description={`Stops the machine after this many minutes without players. 0 turns it off. Never stops while players are online or the player count is unknown. The minimum is ${MIN_IDLE_STOP_MINUTES} minutes.`}
          type="number"
          min={0}
          max={1440}
          step={1}
          rootClassName="max-w-full"
        />

        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? (
            <IconLoader2 className="animate-spin" />
          ) : (
            <IconDeviceFloppy />
          )}
          Save
        </Button>
      </form>
    </Form>
  );
}
