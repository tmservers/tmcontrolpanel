"use client";

import { addCloudStack } from "@/actions/cloud/setup";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconLoader2, IconPlus } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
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
import {
  TMServerSchema,
  type TMServerSchemaType,
} from "../tm-server/tm-server-schema";

const AddStackSchema = TMServerSchema.superRefine(requireReplaceTarget);

export default function CloudStackForm({
  projectId,
  serverId,
  onAdded,
}: {
  projectId: string;
  serverId: string;
  onAdded?: () => void;
}) {
  const queryClient = useQueryClient();
  const { groups, servers } = usePanelTargets();

  const form = useForm<TMServerSchemaType>({
    resolver: zodResolver(AddStackSchema),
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
      const { data, error } = await addCloudStack(projectId, serverId, {
        ...values,
        newGroup: true,
        serverController: cleanServerController(values.serverController),
      });
      if (error) {
        throw new ServerError(error, "AddCloudStackError");
      }
      toast.success(`${data.name} added`);
      if (data.panelServerError) {
        toast.warning("The panel server wasn't fully set up", {
          description: data.panelServerError,
        });
      }
      onAdded?.();
    } catch (error) {
      toast.error("Failed to add Trackmania server", {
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
            <IconPlus />
          )}
          {isSubmitting
            ? "Adding server… this can take a minute"
            : "Add server"}
        </Button>
      </form>
    </Form>
  );
}
