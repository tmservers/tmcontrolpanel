"use client";

import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { getErrorMessage } from "@/lib/utils";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconDeviceFloppy } from "@tabler/icons-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  DashboardNameSchema,
  DashboardNameSchemaType,
} from "./dashboard-name-schema";

// Name form shared by creating and renaming; onSubmit resolves once the write succeeded
export default function DashboardNameForm({
  initialName = "",
  submitLabel,
  errorTitle,
  onSubmit,
  callback,
}: {
  initialName?: string;
  submitLabel: string;
  errorTitle: string;
  onSubmit: (name: string) => Promise<void>;
  callback: () => void;
}) {
  const form = useForm<DashboardNameSchemaType>({
    resolver: zodResolver(DashboardNameSchema),
    defaultValues: { name: initialName },
  });

  async function submit(values: DashboardNameSchemaType) {
    try {
      await onSubmit(values.name);
      callback();
    } catch (error) {
      toast.error(errorTitle, { description: getErrorMessage(error) });
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(submit)}
        className="flex flex-col gap-4"
      >
        <FormElement
          name="name"
          label="Name"
          rootClassName="max-w-full"
          placeholder="My dashboard"
          autoFocus
          isRequired
        />
        <Button
          type="submit"
          className="w-full"
          disabled={form.formState.isSubmitting}
        >
          <IconDeviceFloppy />
          {form.formState.isSubmitting ? "Saving..." : submitLabel}
        </Button>
      </form>
    </Form>
  );
}
