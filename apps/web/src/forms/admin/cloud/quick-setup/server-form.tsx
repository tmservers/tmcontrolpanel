"use client";

import { createCloudServerSetup } from "@/actions/cloud/setup";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { Hint } from "@/components/ui/hint";
import { queryKeys } from "@/lib/api-client/query";
import { defaultCloudServerTypeId } from "@/lib/cloud/defaults";
import type {
  CloudLocation,
  CloudProviderKind,
  CloudServerType,
} from "@/lib/cloud/types";
import { serverNameFromLogin } from "@/lib/hetzner-defaults";
import { getErrorMessage } from "@/lib/utils";
import type { HetznerSSHKey } from "@/types/api/hetzner/ssh-keys";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  IconArrowNarrowLeft,
  IconLoader2,
  IconRocket,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { LaunchedCloudServer } from "../setup-steps/cloud/cloud-launch-step";
import {
  CloudServerSetupSchema,
  type CloudServerSetupSchemaType,
} from "../setup-steps/cloud/cloud-server-setup-schema";
import ControllerFields, { cleanServerController } from "./controller-fields";
import CredentialFields from "./credential-fields";
import CustomizeFields from "./customize-fields";
import PanelTargetFields, {
  requireReplaceTarget,
  usePanelTargets,
} from "./panel-target-fields";

const QuickServerSchema =
  CloudServerSetupSchema.superRefine(requireReplaceTarget);

export default function ServerForm({
  projectId,
  provider,
  locations,
  serverTypes,
  sshKeys,
  onBack,
  onLaunched,
}: {
  projectId: string;
  provider: CloudProviderKind;
  locations: CloudLocation[];
  serverTypes: CloudServerType[];
  // Only Hetzner projects have their own SSH keys to add
  sshKeys?: HetznerSSHKey[];
  onBack: () => void;
  onLaunched: (server: LaunchedCloudServer) => void;
}) {
  const queryClient = useQueryClient();
  const { groups, servers: panelServers } = usePanelTargets();

  const defaultLocation =
    locations.find((l) => l.id === "fsn1")?.id ?? locations[0]?.id ?? "";

  const form = useForm<CloudServerSetupSchemaType>({
    resolver: zodResolver(QuickServerSchema),
    defaultValues: {
      name: serverNameFromLogin(""),
      serverType: defaultCloudServerTypeId(serverTypes, defaultLocation),
      location: defaultLocation,
      sshKeyIds: [],
      dediLogin: "",
      dediPassword: "",
      roomPassword: "",
      createServer: true,
      updateServer: false,
      groupId: groups.length === 1 ? groups[0].id : "",
      serverId: "",
    },
  });

  const [customize, setCustomize] = useState(false);
  const [notice, setNotice] = useState<string>();
  // Bumped to remount the type select, which doesn't follow programmatic changes
  const [typeVersion, setTypeVersion] = useState(0);
  const nameEdited = useRef(false);

  const login = form.watch("dediLogin");
  const locationId = form.watch("location");
  const typeId = form.watch("serverType");

  useEffect(() => {
    if (nameEdited.current) return;
    form.setValue("name", serverNameFromLogin(login));
  }, [login, form]);

  useEffect(() => {
    setNotice(undefined);
    const current = serverTypes.find(
      (t) => t.id === form.getValues("serverType"),
    );
    if (current?.prices.some((p) => p.location === locationId)) return;

    const nextId = defaultCloudServerTypeId(serverTypes, locationId);
    const next = serverTypes.find((t) => t.id === nextId);
    if (!next || next.id === current?.id) return;
    form.setValue("serverType", nextId);
    setTypeVersion((v) => v + 1);
    if (current) {
      setNotice(
        `${current.name} isn't available in this location, switched to ${next.name}.`,
      );
    }
  }, [locationId, serverTypes, form]);

  const serverType = serverTypes.find((t) => t.id === typeId);
  const location = locations.find((l) => l.id === locationId);
  const monthly = serverType?.prices.find((p) => p.location === locationId);
  const price = monthly
    ? `${new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: monthly.currency,
      }).format(monthly.monthly)}/mo`
    : null;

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
      toast.success("Server setup successfully created");
      // Also covers a panel server that was saved but couldn't be added to its group
      if (data.panelServerError) {
        toast.warning("The panel server wasn't fully set up", {
          description: data.panelServerError,
        });
      }
      onLaunched({
        serverId: data.server.id,
        panelServerId: data.panelServerId,
        panelServerError: data.panelServerError,
        name: data.server.name,
      });
    } catch (error) {
      toast.error("Failed to create server setup", {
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
        onSubmit={form.handleSubmit(onSubmit, (errors) => {
          // Don't leave an error hidden inside the collapsed section
          if (
            errors.name ||
            errors.serverType ||
            errors.location ||
            errors.sshKeyIds
          ) {
            setCustomize(true);
          }
        })}
        className="flex min-w-0 flex-col gap-4"
      >
        <CredentialFields />

        <div className="flex flex-col gap-1 rounded-md border bg-muted/50 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <span className="text-muted-foreground">
            {serverType
              ? `${serverType.name} · ${serverType.cores} vCPU · ${serverType.memoryGb} GB · ${location?.city ?? locationId}`
              : "No server type available"}
          </span>
          <span className="font-semibold tabular-nums">
            {price ?? "Price unavailable"}
          </span>
        </div>

        {provider === "lightsail" && (
          <p className="-mt-2 text-xs text-muted-foreground">
            Lightsail bills from creation. The panel adds a static IP, which is
            free while attached.
          </p>
        )}

        <ControllerFields />

        <CustomizeFields
          open={customize}
          onOpenChange={setCustomize}
          onNameEdit={() => (nameEdited.current = true)}
          typeVersion={typeVersion}
          locations={locations}
          serverTypes={serverTypes}
          sshKeys={sshKeys}
          groups={groups}
        />

        {notice && (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        )}

        <PanelTargetFields servers={panelServers} />

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            disabled={isSubmitting}
          >
            <IconArrowNarrowLeft />
            Back
          </Button>
          <Hint
            label={
              !price ? "Choose a server type and location first" : undefined
            }
            wrap
            className="sm:ml-auto"
          >
            <Button
              type="submit"
              className="h-auto min-h-7 whitespace-normal"
              disabled={!price || isSubmitting}
            >
              {isSubmitting ? (
                <IconLoader2 className="animate-spin" />
              ) : (
                <IconRocket />
              )}
              {isSubmitting
                ? "Launching… this can take a few minutes"
                : `Launch server${price ? ` · ${price}` : ""}`}
            </Button>
          </Hint>
        </div>
      </form>
    </Form>
  );
}
