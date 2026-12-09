"use client";

import { addMatchLogin } from "@/actions/cloud/match-events";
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
  matchLoginSchema,
  type MatchLoginInput,
} from "@/lib/cloud/match-events";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconLoader2, IconPlus } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

export default function AddLoginModal({
  data,
  closeModal,
}: DefaultModalProps<{ projectId: string }>) {
  const queryClient = useQueryClient();
  const form = useForm<MatchLoginInput>({
    resolver: zodResolver(matchLoginSchema),
    defaultValues: { login: "", password: "" },
  });

  if (!data) return null;

  async function onSubmit(values: MatchLoginInput) {
    try {
      const { error } = await addMatchLogin(data!.projectId, values);
      if (error) throw new ServerError(error, "AddMatchLoginError");
      toast.success("Server login saved");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.cloud.matchEvents(data!.projectId),
      });
      closeModal?.();
    } catch (error) {
      toast.error("Failed to save server login", {
        description: getErrorMessage(error),
      });
    }
  }

  const { isSubmitting } = form.formState;

  return (
    <ModalContent>
      <DialogHeader className="pr-6">
        <DialogTitle>Add server login</DialogTitle>
        <DialogDescription>
          Adding a login that exists already replaces its password.
        </DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-4"
        >
          <FormElement
            name="login"
            label="Login"
            autoComplete="off"
            rootClassName="max-w-full"
            isRequired
          />
          <FormElement
            name="password"
            label="Password"
            type="password"
            autoComplete="off"
            rootClassName="max-w-full"
            isRequired
          />
          <Button type="submit" className="sm:self-end" disabled={isSubmitting}>
            {isSubmitting ? (
              <IconLoader2 className="animate-spin" />
            ) : (
              <IconPlus />
            )}
            Add login
          </Button>
        </form>
      </Form>
    </ModalContent>
  );
}
