"use client";

import { installServerController } from "@/actions/controllers";
import ConfirmModal from "@/components/modals/confirm-modal";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import ControllerFields, {
  cleanServerController,
} from "@/forms/admin/cloud/quick-setup/controller-fields";
import { ServerControllerSchema } from "@/forms/admin/cloud/setup-steps/simple/server-controller-schema";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconDownload, IconLoader2 } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

const schema = z.object({ serverController: ServerControllerSchema });
type Values = z.infer<typeof schema>;

export default function InstallControllerForm({
  serverId,
  projectId,
  machineId,
  serverNumber,
  replacing,
  onDone,
}: {
  serverId: string;
  projectId: string;
  machineId: string;
  serverNumber: number;
  // True when a controller already runs there and gets replaced
  replacing: boolean;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [isPending, setIsPending] = useState(false);
  const [toConfirm, setToConfirm] = useState<Values | null>(null);
  const form = useForm<Values>({
    // "None" leaves the field undefined, which the schema rejects
    resolver: zodResolver(schema),
    defaultValues: {},
  });
  const type = useWatch({
    control: form.control,
    name: "serverController",
  })?.type;

  async function install(values: Values) {
    const controller = cleanServerController(values.serverController);
    if (!controller) return;
    setIsPending(true);
    try {
      const { error } = await installServerController(serverId, {
        projectId,
        machineId,
        serverNumber,
        controller,
      });
      if (error) throw new ServerError(error, "InstallControllerError");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.serverController.all(serverId),
      });
      toast.success(replacing ? "Controller switched" : "Controller installed");
      onDone();
    } catch (error) {
      toast.error("Failed to install the controller", {
        description: getErrorMessage(error),
      });
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit((values) =>
          replacing ? setToConfirm(values) : install(values),
        )}
        className="flex flex-col gap-4"
        aria-busy={isPending}
      >
        <fieldset disabled={isPending} className="min-w-0">
          <ControllerFields />
        </fieldset>
        {!type && (
          <p className="text-xs text-muted-foreground">
            Choose a controller to install.
          </p>
        )}
        {isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            Installing the controller. This can take a few minutes while the
            image downloads.
          </p>
        )}
        <Button type="submit" disabled={isPending || !type}>
          {isPending ? (
            <IconLoader2 className="animate-spin" />
          ) : (
            <IconDownload />
          )}
          {isPending
            ? "Installing..."
            : replacing
              ? "Switch controller"
              : "Install controller"}
        </Button>
      </form>
      {toConfirm && (
        <ConfirmModal
          isOpen
          onClose={() => setToConfirm(null)}
          onConfirm={() => install(toConfirm)}
          title="Switch controller"
          description="The current controller is removed and its data is kept. The new controller starts in its place."
          confirmText="Switch"
          cancelText="Cancel"
        />
      )}
    </Form>
  );
}
