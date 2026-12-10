"use client";

import {
  createMatchEvent,
  updateMatchEvent,
} from "@/actions/cloud/match-events";
import FormElement from "@/components/form/form-element";
import type { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import { usePanelTargets } from "@/forms/admin/cloud/quick-setup/panel-target-fields";
import {
  useCloudLocations,
  useCloudServerTypes,
} from "@/hooks/use-cloud-queries";
import { queryKeys } from "@/lib/api-client/query";
import { defaultCloudServerTypeId } from "@/lib/cloud/defaults";
import type { CloudLocation, CloudServerType } from "@/lib/cloud/types";
import { getErrorMessage } from "@/lib/utils";
import type {
  MatchEventRow,
  MatchSetupRow,
} from "@/services/cloud/match-events";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  IconCheck,
  IconChevronDown,
  IconLoader2,
  IconPlus,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  formatHourly,
  formatWhen,
  fromLocalInput,
  nextWeekSlot,
  toLocalInput,
} from "./helpers";
import {
  planEventFormSchema,
  type PlanEventFormValues,
} from "./plan-event-schema";

export interface PlanEventData {
  projectId: string;
  setups: MatchSetupRow[];
  loginCount: number;
  // An event to copy from
  duplicateOf?: MatchEventRow;
  // A planned event to change
  editOf?: MatchEventRow;
}

export default function PlanEventModal({
  data,
  closeModal,
}: DefaultModalProps<PlanEventData>) {
  if (!data) return null;
  return (
    <ModalContent className="sm:max-w-[min(40rem,calc(100vw-2rem))]">
      <DialogHeader className="pr-6">
        <DialogTitle>
          {data.editOf
            ? "Edit match event"
            : data.duplicateOf
              ? "Duplicate match event"
              : "Plan match event"}
        </DialogTitle>
        <DialogDescription>
          The panel creates a server before the start and deletes it after the
          end.
        </DialogDescription>
      </DialogHeader>
      {data.setups.length === 0 || data.loginCount === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {data.setups.length === 0 && data.loginCount === 0
            ? "Add a setup and a server login first."
            : data.setups.length === 0
              ? "Add a setup first."
              : "Add a server login first."}{" "}
          You find both in the other tabs.
        </p>
      ) : (
        <PlanEventLoader data={data} closeModal={closeModal} />
      )}
    </ModalContent>
  );
}

// Loads the options first, so the selects can start from real defaults
function PlanEventLoader({
  data,
  closeModal,
}: {
  data: PlanEventData;
  closeModal?: () => void;
}) {
  const serverTypes = useCloudServerTypes(data.projectId);
  const locations = useCloudLocations(data.projectId);
  const error = serverTypes.error ?? locations.error;

  if (serverTypes.data && locations.data) {
    return (
      <PlanEventForm
        data={data}
        serverTypes={serverTypes.data}
        locations={locations.data}
        closeModal={closeModal}
      />
    );
  }
  if (error) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-destructive">
          Failed to load plans and locations: {getErrorMessage(error)}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            serverTypes.refetch();
            locations.refetch();
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  return (
    <p role="status" className="text-sm text-muted-foreground">
      Loading plans and locations...
    </p>
  );
}

function planLabel(type: CloudServerType, location: string) {
  const price = type.prices.find((p) => p.location === location);
  return [
    type.name,
    `${type.cores} vCPU`,
    `${type.memoryGb} GB RAM`,
    price && formatHourly(price),
  ]
    .filter(Boolean)
    .join(" · ");
}

function initialValues(
  data: PlanEventData,
  serverTypes: CloudServerType[],
  locations: CloudLocation[],
  allowedGroups: string[],
): PlanEventFormValues {
  const source = data.editOf ?? data.duplicateOf;
  const location = locations.some((l) => l.id === source?.location)
    ? source!.location
    : (locations[0]?.id ?? "");
  const sold = (type: CloudServerType) =>
    type.architecture === "x86" &&
    type.prices.some((p) => p.location === location);
  const sourceType =
    source && serverTypes.find((t) => t.id === source.serverType && sold(t));

  let startsAt: Date;
  let endsAt: Date;
  if (data.editOf) {
    ({ startsAt, endsAt } = data.editOf);
  } else if (source) {
    ({ startsAt, endsAt } = nextWeekSlot(source.startsAt, source.endsAt));
  } else {
    startsAt = new Date();
    startsAt.setMinutes(0, 0, 0);
    startsAt.setHours(startsAt.getHours() + 2);
    endsAt = new Date(startsAt.getTime() + 2 * 60 * 60_000);
  }

  return {
    name: source?.name ?? "",
    setupId: source?.setup?.id ?? data.setups[0]?.id ?? "",
    serverType: sourceType
      ? sourceType.id
      : defaultCloudServerTypeId(serverTypes, location),
    location,
    groupId:
      source?.groupId && allowedGroups.includes(source.groupId)
        ? source.groupId
        : "",
    joinPassword: "",
    removeJoinPassword: false,
    includePlugins: source?.includePlugins ?? false,
    allowFallback: source?.allowFallback ?? true,
    startsAt: toLocalInput(startsAt),
    endsAt: toLocalInput(endsAt),
    leadMinutes: source?.leadMinutes ?? 20,
    idleMinutes: source?.idleMinutes ?? 15,
    maxOvertimeMinutes: source?.maxOvertimeMinutes ?? 180,
  };
}

function PlanEventForm({
  data,
  serverTypes,
  locations,
  closeModal,
}: {
  data: PlanEventData;
  serverTypes: CloudServerType[];
  locations: CloudLocation[];
  closeModal?: () => void;
}) {
  const queryClient = useQueryClient();
  const { editOf } = data;
  const { groups: ownGroups } = usePanelTargets();
  // Keeps a group that this user doesn't manage
  const groups =
    editOf?.groupId && !ownGroups.some((g) => g.id === editOf.groupId)
      ? [...ownGroups, { id: editOf.groupId, name: "Current group" }]
      : ownGroups;
  const [clears, setClears] = useState(0);
  const [timingOpen, setTimingOpen] = useState(false);

  const form = useForm<PlanEventFormValues>({
    resolver: zodResolver(planEventFormSchema),
    defaultValues: initialValues(
      data,
      serverTypes,
      locations,
      groups.map((g) => g.id),
    ),
  });

  const [location, serverType, groupId, removeJoinPassword] = form.watch([
    "location",
    "serverType",
    "groupId",
    "removeJoinPassword",
  ]);
  const [startsAt, endsAt, lead, idle, overtime] = form.watch([
    "startsAt",
    "endsAt",
    "leadMinutes",
    "idleMinutes",
    "maxOvertimeMinutes",
  ]);
  const plans = serverTypes.filter(
    (type) =>
      type.architecture === "x86" &&
      type.prices.some((p) => p.location === location),
  );

  // A plan that isn't sold at the new location is replaced by the default
  useEffect(() => {
    if (plans.some((type) => type.id === serverType)) return;
    form.setValue(
      "serverType",
      defaultCloudServerTypeId(serverTypes, location),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location]);

  async function onSubmit({
    removeJoinPassword: removePassword,
    ...values
  }: PlanEventFormValues) {
    const input = {
      ...values,
      groupId: values.groupId || undefined,
      // For an edit, undefined keeps the password and an empty one removes it
      joinPassword: removePassword ? "" : values.joinPassword || undefined,
      startsAt: fromLocalInput(values.startsAt).toISOString(),
      endsAt: fromLocalInput(values.endsAt).toISOString(),
    };
    try {
      const { error } = editOf
        ? await updateMatchEvent(data.projectId, editOf.id, input)
        : await createMatchEvent(data.projectId, input);
      if (error) throw new ServerError(error, "SaveMatchEventError");
      toast.success(editOf ? "Match event saved" : "Match event planned");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.cloud.matchEvents(data.projectId),
      });
      closeModal?.();
    } catch (error) {
      toast.error(`Failed to ${editOf ? "save" : "plan"} match event`, {
        description: getErrorMessage(error),
      });
    }
  }

  const summary = describeTiming(startsAt, endsAt, lead, idle, overtime);
  const { isSubmitting } = form.formState;

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex min-w-0 flex-col gap-4"
      >
        {data.duplicateOf && (
          <p className="text-xs text-muted-foreground">
            Check the start and end. Past times moved ahead by whole weeks.
            {data.duplicateOf.hasJoinPassword &&
              " The join password can't be copied. Enter it again if the server needs one."}
          </p>
        )}

        <FormElement
          name="name"
          label="Name"
          description="Also the name of the server in the game."
          rootClassName="max-w-full"
          isRequired
        />

        <FormElement
          name="setupId"
          label="Setup"
          placeholder="Select a setup"
          type="select"
          options={data.setups.map((s) => ({ label: s.name, value: s.id }))}
          rootClassName="max-w-full"
          isRequired
        />

        <FormElement
          name="location"
          label="Location"
          placeholder="Select a location"
          type="select"
          options={locations.map((l) => ({
            value: l.id,
            label: l.description,
          }))}
          rootClassName="max-w-full"
          isRequired
        />

        <FormElement
          // The select doesn't follow programmatic changes, so remount on them
          key={`plan-${location}-${serverType}`}
          name="serverType"
          label="Plan"
          placeholder="Select a plan"
          type="select"
          options={plans.map((type) => ({
            value: type.id,
            label: planLabel(type, location),
          }))}
          rootClassName="max-w-full"
          isRequired
        />

        {groups.length > 0 && (
          <FormElement
            key={`group-${clears}`}
            name="groupId"
            label="Add to group"
            tooltip="Without a group, only you and panel admins can manage the server."
            placeholder="No group"
            type="select"
            options={groups.map((g) => ({ label: g.name, value: g.id }))}
            onClear={
              groupId
                ? () => {
                    form.setValue("groupId", "");
                    setClears((v) => v + 1);
                  }
                : undefined
            }
            rootClassName="max-w-full"
          />
        )}

        <FormElement
          name="joinPassword"
          label="Join password"
          type="password"
          autoComplete="new-password"
          description={
            editOf?.hasJoinPassword
              ? "Leave empty to keep the current password. No spaces."
              : "Optional. Players need it to join. No spaces."
          }
          isDisabled={removeJoinPassword}
          rootClassName="max-w-full"
        />
        {editOf?.hasJoinPassword && (
          <FormElement
            name="removeJoinPassword"
            type="switch"
            placeholder="Remove the join password"
          />
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormElement
            name="startsAt"
            label="Start"
            type="datetime-local"
            rootClassName="max-w-full"
            isRequired
          />
          <FormElement
            name="endsAt"
            label="End"
            type="datetime-local"
            rootClassName="max-w-full"
            isRequired
          />
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">
          Times are in your local time zone.
        </p>

        <FormElement
          name="includePlugins"
          type="switch"
          placeholder="Install the setup's plugins"
        />

        <FormElement
          name="allowFallback"
          type="switch"
          label="Backup machine"
          description="Another plan or a nearby location, at least as strong and at most twice the price per hour."
          placeholder="Use it when this machine can't be created"
          rootClassName="max-w-full"
        />

        <Collapsible open={timingOpen} onOpenChange={setTimingOpen}>
          <CollapsibleTrigger asChild>
            <Button type="button" variant="outline" size="sm">
              Timing
              <IconChevronDown
                className={timingOpen ? "rotate-180 transition" : "transition"}
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-3 flex flex-col gap-4">
            <FormElement
              name="leadMinutes"
              label="Create the server this many minutes before the start"
              description="10 to 120 minutes."
              type="number"
              min={10}
              max={120}
              step={1}
              rootClassName="max-w-full"
            />
            <FormElement
              name="idleMinutes"
              label="Delete the server once it has been empty for (minutes)"
              description="5 to 120 minutes. A server that is already empty is deleted right at the end."
              type="number"
              min={5}
              max={120}
              step={1}
              rootClassName="max-w-full"
            />
            <FormElement
              name="maxOvertimeMinutes"
              label="At the latest this many minutes after the end"
              description="0 to 720 minutes. The server is deleted then, even with players on it."
              type="number"
              min={0}
              max={720}
              step={1}
              rootClassName="max-w-full"
            />
          </CollapsibleContent>
        </Collapsible>

        {summary && (
          <p role="status" className="text-sm text-muted-foreground">
            {summary}
          </p>
        )}

        <Button type="submit" className="sm:self-end" disabled={isSubmitting}>
          {isSubmitting ? (
            <IconLoader2 className="animate-spin" />
          ) : editOf ? (
            <IconCheck />
          ) : (
            <IconPlus />
          )}
          {editOf ? "Save" : data.duplicateOf ? "Plan copy" : "Plan event"}
        </Button>
      </form>
    </Form>
  );
}

function describeTiming(
  startsAt: string,
  endsAt: string,
  lead: number,
  idle: number,
  overtime: number,
): string | null {
  const start = fromLocalInput(startsAt);
  const end = fromLocalInput(endsAt);
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    [lead, idle, overtime].some((v) => typeof v !== "number" || Number.isNaN(v))
  ) {
    return null;
  }
  const created = new Date(start.getTime() - lead * 60_000);
  const latest = new Date(end.getTime() + overtime * 60_000);
  const when =
    created.getTime() <= Date.now()
      ? "within a minute"
      : `at ${formatWhen(created)}`;
  return `The server is created ${when} and deleted after ${formatWhen(end)} once it has been empty for ${idle} minutes, at the latest at ${formatWhen(latest)}.`;
}
