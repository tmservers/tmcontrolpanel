"use client";

import { addGroupBan } from "@/actions/database/group-bans";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconBan } from "@tabler/icons-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { GroupBanSchema, GroupBanSchemaType } from "./group-ban-schema";

export default function GroupBanForm({
  groupId,
  callback,
}: {
  groupId: string;
  callback?: () => void;
}) {
  const form = useForm<GroupBanSchemaType>({
    resolver: zodResolver(GroupBanSchema),
    defaultValues: { login: "", reason: "", expiresAt: "" },
  });

  async function onSubmit(values: GroupBanSchemaType) {
    try {
      const { error } = await addGroupBan(groupId, {
        login: values.login,
        reason: values.reason,
        expiresAt: values.expiresAt ? new Date(values.expiresAt) : null,
      });
      if (error) {
        throw new ServerError(error, "AddGroupBanError");
      }
      toast.success("Ban successfully added");
      form.reset();
      callback?.();
    } catch (error) {
      toast.error("Failed to add ban", {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-3"
      >
        <div className="grid items-start gap-3 sm:grid-cols-3">
          <FormElement
            name="login"
            label="Login"
            placeholder="Login or account ID"
            isRequired
          />
          <FormElement
            name="reason"
            label="Reason"
            placeholder="Optional reason"
          />
          <FormElement
            name="expiresAt"
            label="Expires"
            tooltip="Leave empty for a permanent ban"
            type="datetime-local"
          />
        </div>
        <Button
          type="submit"
          className="self-end"
          disabled={form.formState.isSubmitting}
        >
          <IconBan />
          Add ban
        </Button>
      </form>
    </Form>
  );
}
