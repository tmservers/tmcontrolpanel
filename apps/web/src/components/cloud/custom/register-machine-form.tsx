"use client";

import {
  registerCustomMachine,
  type RegisteredMachine,
} from "@/actions/cloud/custom";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import {
  RegisterMachineSchema,
  type RegisterMachineSchemaType,
} from "@/forms/admin/cloud/setup-steps/custom/register-machine-schema";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconLoader2, IconPlus } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";

export default function RegisterMachineForm({
  projectId,
  onRegistered,
}: {
  projectId: string;
  onRegistered: (machine: RegisteredMachine) => void;
}) {
  const queryClient = useQueryClient();
  const form = useForm<
    RegisterMachineSchemaType,
    unknown,
    z.output<typeof RegisterMachineSchema>
  >({
    resolver: zodResolver(RegisterMachineSchema),
    defaultValues: {
      name: "",
      host: "",
      sshPort: 22,
      rootPassword: "",
      hostKeyFingerprint: "",
    },
  });

  async function onSubmit(values: z.output<typeof RegisterMachineSchema>) {
    try {
      const { data, error } = await registerCustomMachine(projectId, values);
      if (error) {
        throw new ServerError(error, "RegisterCustomMachineError");
      }
      toast.success(`${data.id} registered`);
      queryClient.invalidateQueries({
        queryKey: queryKeys.cloud.servers(projectId),
      });
      onRegistered(data);
    } catch (error) {
      toast.error("Failed to register machine", {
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
          Requirements: Debian or Ubuntu on x86_64, root SSH access, 2 GB RAM
          and systemd.
        </p>
        <FormElement
          name="name"
          label="Name"
          placeholder="my-vps"
          rootClassName="max-w-full"
          isRequired
        />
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
            For the machine this panel runs on, use host.docker.internal. With
            GBX workers on several hosts, use an address all of them reach, such
            as a WireGuard or other private network IP.
          </p>
        </div>
        <FormElement
          name="rootPassword"
          label="Root password (optional)"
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
            <IconPlus />
          )}
          Register machine
        </Button>
      </form>
    </Form>
  );
}
