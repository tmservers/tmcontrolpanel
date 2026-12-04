"use client";

import { saveServerStatusPage } from "@/actions/database/status-page";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconDeviceFloppy } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  STATUS_PAGE_SECTION_FIELDS,
  STATUS_PAGE_SECTION_LABELS,
  STATUS_PAGE_SECTIONS,
  statusPageSettingsSchema,
  type StatusPageSettings,
} from "@tmcontrolpanel/shared";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

export default function StatusPageForm({
  serverId,
  settings,
}: {
  serverId: string;
  settings: StatusPageSettings;
}) {
  const queryClient = useQueryClient();
  const form = useForm<StatusPageSettings>({
    resolver: zodResolver(statusPageSettingsSchema),
    defaultValues: settings,
  });

  async function onSubmit(values: StatusPageSettings) {
    try {
      const { data, error } = await saveServerStatusPage(serverId, values);
      if (error) throw new ServerError(error, "SaveServerStatusPageError");
      form.reset(data.settings);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.serverStatusPage(serverId),
      });
      toast.success("Status page settings saved");
    } catch (error) {
      toast.error("Failed to save status page settings", {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex max-w-92 flex-col gap-4"
      >
        <FormElement name="enabled" type="switch" placeholder="Enabled" />
        <p className="text-sm font-medium">Visible sections</p>
        {STATUS_PAGE_SECTIONS.map((section) => (
          <FormElement
            key={section}
            name={STATUS_PAGE_SECTION_FIELDS[section]}
            type="switch"
            placeholder={STATUS_PAGE_SECTION_LABELS[section].label}
            description={STATUS_PAGE_SECTION_LABELS[section].description}
          />
        ))}
        <Button
          type="submit"
          className="mt-2 w-full"
          disabled={form.formState.isSubmitting}
        >
          <IconDeviceFloppy />
          {form.formState.isSubmitting ? "Saving..." : "Save"}
        </Button>
      </form>
    </Form>
  );
}
