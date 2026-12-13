"use client";

import { connectServerMachine } from "@/actions/controllers";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import {
  ConnectMachineSchema,
  type ConnectMachineSchemaType,
} from "@/forms/controllers/connect-machine-schema";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconLoader2, IconPlugConnected } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";

export default function ConnectMachineForm({
  serverId,
  defaultHost,
}: {
  serverId: string;
  defaultHost: string;
}) {
  const queryClient = useQueryClient();
  const form = useForm<
    ConnectMachineSchemaType,
    unknown,
    z.output<typeof ConnectMachineSchema>
  >({
    resolver: zodResolver(ConnectMachineSchema),
    defaultValues: {
      host: defaultHost,
      sshPort: 22,
      username: "root",
      password: "",
      hostKeyFingerprint: "",
    },
  });

  async function onSubmit(values: z.output<typeof ConnectMachineSchema>) {
    try {
      const { data, error } = await connectServerMachine(serverId, values);
      if (error) throw new ServerError(error, "ConnectMachineError");
      if (data?.keyInstalled) toast.success("Machine connected");
      else
        toast.success("Machine saved", {
          description: "Add the panel's public key to finish connecting.",
        });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.serverController.all(serverId),
      });
    } catch (error) {
      toast.error("Failed to connect the machine", {
        description: getErrorMessage(error),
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
        <p className="text-sm text-muted-foreground">
          Log in as root, or as a user in the docker group who can read and
          change the controller&apos;s Compose files.
        </p>
        <div className="grid items-start gap-4 sm:grid-cols-[1fr_8rem]">
          <FormElement
            name="host"
            label="Host"
            placeholder="IPv4 address or host name"
            rootClassName="max-w-full"
            isRequired
          />
          <FormElement
            name="sshPort"
            label="SSH port"
            type="number"
            min={1}
            max={65535}
            rootClassName="max-w-full"
            isRequired
          />
          {/* Below both inputs so they stay aligned */}
          <p className="-mt-2 text-sm text-muted-foreground sm:col-span-2">
            For the machine this panel runs on, use host.docker.internal.
          </p>
        </div>
        <FormElement
          name="username"
          label="User"
          autoComplete="off"
          rootClassName="max-w-full"
          isRequired
        />
        <FormElement
          name="password"
          label="Password (optional)"
          description="Used once to install the panel's key; never stored."
          type="password"
          autoComplete="new-password"
          rootClassName="max-w-full"
        />
        <FormElement
          name="hostKeyFingerprint"
          label="Expected host key fingerprint (optional)"
          description="Run ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub on the machine. Without it, the first key seen is trusted."
          placeholder="SHA256:..."
          autoComplete="off"
          rootClassName="max-w-full"
        />
        <Button type="submit" className="sm:self-end" disabled={isSubmitting}>
          {isSubmitting ? (
            <IconLoader2 className="animate-spin" />
          ) : (
            <IconPlugConnected />
          )}
          Connect machine
        </Button>
      </form>
    </Form>
  );
}
