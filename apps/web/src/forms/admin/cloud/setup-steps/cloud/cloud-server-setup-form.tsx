"use client";

import { createCloudServerSetup } from "@/actions/cloud/setup";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import {
  useCloudLocations,
  useCloudProject,
  useCloudServerTypes,
} from "@/hooks/use-cloud-queries";
import { queryKeys } from "@/lib/api-client/query";
import { billingNote } from "@/lib/cloud/billing";
import type { CloudLocation, CloudServerType } from "@/lib/cloud/types";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconLoader2, IconRocket } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import ControllerFields, {
  cleanServerController,
} from "../../quick-setup/controller-fields";
import CredentialFields from "../../quick-setup/credential-fields";
import PanelTargetFields, {
  GroupField,
  requireReplaceTarget,
  usePanelTargets,
} from "../../quick-setup/panel-target-fields";
import type { LaunchedCloudServer } from "./cloud-launch-step";
import {
  CloudServerSetupSchema,
  type CloudServerSetupSchemaType,
} from "./cloud-server-setup-schema";

const CreateSchema = CloudServerSetupSchema.superRefine(requireReplaceTarget);

type Props = {
  projectId: string;
  onLaunched: (server: LaunchedCloudServer) => void;
};

function planLabel(type: CloudServerType, location: string) {
  const price = type.prices.find((p) => p.location === location);
  const monthly =
    price &&
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: price.currency,
    }).format(price.monthly);
  return [
    type.name,
    `${type.cores} vCPU`,
    `${type.memoryGb} GB RAM`,
    `${type.diskGb} GB disk`,
    monthly && `${monthly}/mo`,
  ]
    .filter(Boolean)
    .join(" · ");
}

// Loads the options first, so the selects can start from real defaults
export default function CloudServerSetupForm(props: Props) {
  const serverTypes = useCloudServerTypes(props.projectId);
  const locations = useCloudLocations(props.projectId);
  const error = serverTypes.error ?? locations.error;

  if (serverTypes.data && locations.data) {
    return (
      <SetupFields
        {...props}
        serverTypes={serverTypes.data}
        locations={locations.data}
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

function SetupFields({
  projectId,
  onLaunched,
  serverTypes,
  locations,
}: Props & {
  serverTypes: CloudServerType[];
  locations: CloudLocation[];
}) {
  const queryClient = useQueryClient();
  const { groups, servers } = usePanelTargets();
  const provider = useCloudProject(projectId).data?.provider;
  const note = provider && billingNote(provider);

  const form = useForm<CloudServerSetupSchemaType>({
    resolver: zodResolver(CreateSchema),
    defaultValues: {
      name: "",
      serverType: "",
      location: locations[0]?.id ?? "",
      dediLogin: "",
      dediPassword: "",
      roomPassword: "",
      createServer: true,
      updateServer: false,
      groupId: groups.length === 1 ? groups[0].id : "",
      serverId: "",
    },
  });

  const location = form.watch("location");
  const plans = serverTypes.filter((type) =>
    type.prices.some((p) => p.location === location),
  );

  useEffect(() => {
    const selected = form.getValues("serverType");
    const sold = serverTypes
      .find((type) => type.id === selected)
      ?.prices.some((p) => p.location === location);
    if (selected && !sold) form.setValue("serverType", "");
  }, [location, serverTypes, form]);

  async function onSubmit(values: CloudServerSetupSchemaType) {
    try {
      const { data, error } = await createCloudServerSetup(projectId, {
        ...values,
        newGroup: true,
        serverController: cleanServerController(values.serverController),
      });
      if (error) {
        throw new ServerError(error, "CreateCloudServerSetupError");
      }
      toast.success("Server created");
      // Also covers a panel server that was saved but couldn't be added to its group
      if (data.panelServerError) {
        toast.warning("The panel server wasn't fully set up", {
          description: data.panelServerError,
        });
      }
      onLaunched({
        serverId: data.server.id,
        name: data.server.name,
        panelServerId: data.panelServerId,
        panelServerError: data.panelServerError,
      });
    } catch (error) {
      toast.error("Failed to create server", {
        description: getErrorMessage(error),
      });
    } finally {
      // A failed create can still leave a billed machine behind, so always refresh
      queryClient.invalidateQueries({
        queryKey: queryKeys.cloud.servers(projectId),
      });
    }
  }

  const { isSubmitting } = form.formState;

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex min-w-0 flex-col gap-4"
      >
        <FormElement
          name="name"
          label="Server name"
          placeholder="trackmania-server"
          description="Lowercase letters, digits, dashes and dots"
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

        <div className="flex flex-col gap-2">
          <FormElement
            // The select doesn't follow programmatic changes, so remount per location
            key={`plan-${location}`}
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
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>

        <CredentialFields />
        <ControllerFields />
        <PanelTargetFields servers={servers} />
        <GroupField groups={groups} />

        <Button
          type="submit"
          className="h-auto min-h-7 whitespace-normal sm:self-end"
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <IconLoader2 className="animate-spin" />
          ) : (
            <IconRocket />
          )}
          {isSubmitting
            ? "Creating server… this can take a few minutes"
            : "Create server"}
        </Button>
      </form>
    </Form>
  );
}
