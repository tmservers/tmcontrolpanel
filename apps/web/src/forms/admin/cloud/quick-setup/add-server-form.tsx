"use client";

import { addCloudStack } from "@/actions/cloud/setup";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { queryKeys } from "@/lib/api-client/query";
import type { CloudServer } from "@/lib/cloud/types";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  IconArrowNarrowLeft,
  IconLoader2,
  IconPlus,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { LaunchedCloudServer } from "../setup-steps/cloud/cloud-launch-step";
import {
  TMServerSchema,
  TMServerSchemaType,
} from "../setup-steps/tm-server/tm-server-schema";
import ControllerFields, { cleanServerController } from "./controller-fields";
import CredentialFields from "./credential-fields";
import PanelTargetFields, {
  GroupField,
  requireReplaceTarget,
  usePanelTargets,
} from "./panel-target-fields";

const AddServerSchema = TMServerSchema.superRefine(requireReplaceTarget);

export default function AddServerForm({
  projectId,
  machine,
  onBack,
  onLaunched,
}: {
  projectId: string;
  machine: CloudServer;
  onBack: () => void;
  onLaunched: (server: LaunchedCloudServer) => void;
}) {
  const queryClient = useQueryClient();
  const { groups, servers } = usePanelTargets();

  const form = useForm<TMServerSchemaType>({
    resolver: zodResolver(AddServerSchema),
    defaultValues: {
      dediLogin: "",
      dediPassword: "",
      roomPassword: "",
      createServer: true,
      updateServer: false,
      groupId: groups.length === 1 ? groups[0].id : "",
      serverId: "",
    },
  });

  async function onSubmit(values: TMServerSchemaType) {
    try {
      const { data, error } = await addCloudStack(projectId, machine.id, {
        ...values,
        newGroup: true,
        serverController: cleanServerController(values.serverController),
      });
      if (error) {
        throw new ServerError(error, "AddCloudStackError");
      }
      toast.success("Server successfully added");
      // Also covers a panel server that was saved but couldn't be added to its group
      if (data.panelServerError) {
        toast.warning("The panel server wasn't fully set up", {
          description: data.panelServerError,
        });
      }
      onLaunched({
        serverId: machine.id,
        panelServerId: data.panelServerId,
        panelServerError: data.panelServerError,
        name: data.name,
        machineName: machine.name,
      });
    } catch (error) {
      toast.error("Failed to add server", {
        description: getErrorMessage(error),
      });
    } finally {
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
        <p className="text-sm break-words text-muted-foreground">
          Adding to {[machine.name, machine.ipv4].filter(Boolean).join(" · ")}
        </p>

        <CredentialFields />
        <ControllerFields />
        <PanelTargetFields servers={servers} />
        <GroupField groups={groups} />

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
          <Button
            type="submit"
            className="h-auto min-h-7 whitespace-normal sm:ml-auto"
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <IconLoader2 className="animate-spin" />
            ) : (
              <IconPlus />
            )}
            {isSubmitting
              ? "Adding server… this can take a minute"
              : "Add server"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
