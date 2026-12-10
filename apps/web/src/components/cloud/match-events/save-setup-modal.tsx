"use client";

import { createMatchSetup } from "@/actions/cloud/match-events";
import FormElement from "@/components/form/form-element";
import type { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import { queryKeys } from "@/lib/api-client/query";
import {
  matchSetupSchema,
  type MatchSetupInput,
} from "@/lib/cloud/match-events";
import { getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { routePermissions } from "@/routes";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconDeviceFloppy, IconLoader2 } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

export default function SaveSetupModal({
  data,
  closeModal,
}: DefaultModalProps<{ projectId: string }>) {
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const form = useForm<MatchSetupInput>({
    resolver: zodResolver(matchSetupSchema),
    defaultValues: { name: "", serverId: "" },
  });

  if (!data) return null;

  // Servers the user administers, directly or through a group
  const known = new Map<string, string>();
  for (const server of [
    ...(session?.user.servers ?? []),
    ...(session?.user.groups.flatMap((g) => g.servers) ?? []),
  ]) {
    if (
      hasPermissionSync(session, routePermissions.servers.settings, server.id)
    )
      known.set(server.id, server.name);
  }
  const servers = [...known].map(([value, label]) => ({ value, label }));

  async function onSubmit(values: MatchSetupInput) {
    try {
      const { data: saved, error } = await createMatchSetup(
        data!.projectId,
        values,
      );
      if (error) throw new ServerError(error, "CreateMatchSetupError");
      toast.success("Setup saved", {
        description: `${saved.files} files copied.`,
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.cloud.matchEvents(data!.projectId),
      });
      closeModal?.();
    } catch (error) {
      toast.error("Failed to save setup", {
        description: getErrorMessage(error),
      });
    }
  }

  const { isSubmitting } = form.formState;

  return (
    <ModalContent>
      <DialogHeader className="pr-6">
        <DialogTitle>Save setup</DialogTitle>
        <DialogDescription>
          The server must be online and have a file manager. Its maps, custom
          scripts, settings, plugin settings, plugin theme and guest list are
          copied, not its passwords.
        </DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-4"
        >
          <FormElement
            name="name"
            label="Name"
            rootClassName="max-w-full"
            isRequired
          />
          <FormElement
            name="serverId"
            label="Server"
            placeholder="Select a server"
            type="select"
            options={servers}
            isDisabled={isSubmitting}
            rootClassName="max-w-full"
            isRequired
          />
          {servers.length === 0 && (
            <p className="text-xs text-muted-foreground">
              You administer no servers to copy from.
            </p>
          )}
          <Button
            type="submit"
            className="h-auto min-h-7 whitespace-normal sm:self-end"
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <IconLoader2 className="animate-spin" />
            ) : (
              <IconDeviceFloppy />
            )}
            {isSubmitting ? "Copying… this can take a minute" : "Save setup"}
          </Button>
        </form>
      </Form>
    </ModalContent>
  );
}
