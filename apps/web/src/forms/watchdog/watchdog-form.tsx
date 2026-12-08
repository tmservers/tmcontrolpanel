"use client";

import { saveServerWatchdog } from "@/actions/database/watchdog";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { queryKeys } from "@/lib/api-client/query";
import { PROVIDER_LABELS } from "@/lib/cloud/types";
import { getErrorMessage } from "@/lib/utils";
import type { ServerWatchdog } from "@/services/database/watchdog";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconDeviceFloppy } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  WATCHDOG_ACTION_LABELS,
  WATCHDOG_ACTIONS,
  type WatchdogSettings,
} from "@tmcontrolpanel/shared";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import {
  toFormValues,
  watchdogFormSchema,
  type WatchdogFormValues,
} from "./watchdog-schema";

const CHECK_RANGE = "0 turns the check off, otherwise 60 to 86400.";

export default function WatchdogForm({
  serverId,
  watchdog,
}: {
  serverId: string;
  watchdog: ServerWatchdog;
}) {
  const queryClient = useQueryClient();
  const form = useForm<WatchdogFormValues, unknown, WatchdogSettings>({
    resolver: zodResolver(watchdogFormSchema),
    defaultValues: toFormValues(watchdog.settings),
  });
  const action = useWatch({ control: form.control, name: "action" });
  const projectId = useWatch({
    control: form.control,
    name: "hetznerProjectId",
  });

  // A server admin may see a target in a project they have no rights on
  const storedProject = watchdog.settings.hetznerProjectId;
  const projectOptions = watchdog.cloudProjects.map((project) => ({
    label: `${project.name} (${PROVIDER_LABELS[project.provider]})`,
    value: project.id,
  }));
  if (
    storedProject &&
    !projectOptions.some((option) => option.value === storedProject)
  ) {
    projectOptions.push({
      label: "Current project (no admin access)",
      value: storedProject,
    });
  }

  // A project the user can't see keeps whichever target field it was saved with
  const selected = watchdog.cloudProjects.find((p) => p.id === projectId);
  const hetznerTarget = selected
    ? selected.provider === "hetzner"
    : watchdog.settings.cloudServerId === null;

  async function onSubmit(values: WatchdogSettings) {
    try {
      const { data, error } = await saveServerWatchdog(serverId, values);
      if (error) throw new ServerError(error, "SaveServerWatchdogError");
      form.reset(toFormValues(data));
      await queryClient.invalidateQueries({
        queryKey: queryKeys.serverWatchdog(serverId),
      });
      toast.success("Watchdog settings saved");
    } catch (error) {
      toast.error("Failed to save watchdog settings", {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <Form {...form}>
      <form
        // Errors on hidden target fields would otherwise fail silently
        onSubmit={form.handleSubmit(onSubmit, () =>
          toast.error("Check the watchdog settings", {
            description: "Some values are missing or out of range.",
          }),
        )}
        className="flex max-w-92 flex-col gap-4"
      >
        <FormElement name="enabled" type="switch" placeholder="Enabled" />
        <FormElement
          name="action"
          label="Action"
          type="select"
          description="What happens when the server is unhealthy."
          options={WATCHDOG_ACTIONS.map((value) => ({
            label: WATCHDOG_ACTION_LABELS[value],
            value,
          }))}
        />
        <FormElement
          name="pingTimeoutSec"
          tooltip="How long to wait for the server to answer one ping before it counts as failed."
          label="Ping timeout (seconds)"
          type="number"
          min={2}
          max={60}
        />
        <FormElement
          name="pingFailures"
          label="Failed pings"
          type="number"
          description="Failed pings in a row before the server counts as unhealthy."
          min={1}
          max={20}
        />
        <FormElement
          name="offlineSec"
          label="Offline (seconds)"
          type="number"
          description={`How long the server may be unreachable. ${CHECK_RANGE}`}
          min={0}
          max={86400}
        />
        <FormElement
          name="callbackSilenceSec"
          label="Callback silence (seconds)"
          type="number"
          description={`How long the server may send no callbacks. ${CHECK_RANGE}`}
          min={0}
          max={86400}
        />
        <FormElement
          name="playerStallSec"
          label="Player stall (seconds)"
          type="number"
          description={`How long players may be idle before the watchdog checks that the game mode still answers. AFK players alone never trigger it. ${CHECK_RANGE}`}
          min={0}
          max={86400}
        />
        <FormElement
          name="maxAttempts"
          tooltip="How many times the watchdog tries the recovery action before it gives up."
          label="Maximum attempts"
          type="number"
          min={1}
          max={10}
        />
        <FormElement
          name="backoffSec"
          label="Backoff (seconds)"
          type="number"
          description="Delay between attempts. Doubles each attempt, capped at 1 hour."
          min={30}
          max={3600}
        />
        {action !== "notify" && (
          <>
            <p className="text-sm text-muted-foreground">
              Setting or changing a recovery action or its target requires admin
              rights on the cloud project.
            </p>
            <FormElement
              name="hetznerProjectId"
              label="Cloud project"
              type="select"
              placeholder={
                projectOptions.length
                  ? "Select a project"
                  : "No projects available"
              }
              options={projectOptions}
              isRequired
            />
            {hetznerTarget ? (
              <FormElement
                key="hetznerServerId"
                name="hetznerServerId"
                tooltip="The Hetzner Cloud server that runs this Trackmania server."
                label="Hetzner server ID"
                type="number"
                min={1}
                isRequired
              />
            ) : (
              <FormElement
                key="cloudServerId"
                name="cloudServerId"
                tooltip="The machine that runs this Trackmania server, as named on the cloud project page."
                label="Machine name"
                isRequired
              />
            )}
            <FormElement
              name="tmServerNumber"
              label="Trackmania server number"
              type="number"
              description="The stack number on the machine (the first server is 0), needed for a container restart."
              min={0}
              max={64}
              isRequired={action === "restart"}
            />
          </>
        )}
        <Button
          type="submit"
          className="mt-2 w-full"
          disabled={form.formState.isSubmitting}
        >
          <IconDeviceFloppy />
          {form.formState.isSubmitting ? "Saving..." : "Save"}
        </Button>
      </form>
    </Form>
  );
}
