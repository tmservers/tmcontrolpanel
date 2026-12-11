"use client";

import { createWebhook, updateWebhook } from "@/actions/database/webhooks";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import type { ResourceTarget } from "@/lib/api-keys/authenticate";
import { getErrorMessage } from "@/lib/utils";
import type { WebhookRow } from "@/services/database/webhooks";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconDeviceFloppy, IconPlus } from "@tabler/icons-react";
import {
  WEBHOOK_EVENT_DESCRIPTIONS,
  WEBHOOK_EVENTS,
} from "@tmcontrolpanel/shared";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { webhookSchema, WebhookSchemaType } from "./webhook-schema";

type WebhookFormProps =
  | {
      target: ResourceTarget;
      webhook?: undefined;
      // The signing secret is null for Discord webhooks
      callback: (secret: string | null) => void;
    }
  | {
      target?: undefined;
      webhook: WebhookRow;
      callback: () => void;
    };

export default function WebhookForm(props: WebhookFormProps) {
  const { webhook } = props;
  const form = useForm<WebhookSchemaType>({
    resolver: zodResolver(webhookSchema(!!webhook)),
    defaultValues: {
      name: webhook?.name ?? "",
      type: webhook?.type ?? "discord",
      url: "",
      events: webhook?.events ?? [],
      enabled: webhook?.enabled ?? true,
    },
  });
  const type = useWatch({ control: form.control, name: "type" });

  async function onSubmit({ type, enabled, ...values }: WebhookSchemaType) {
    try {
      if (props.webhook) {
        const { error } = await updateWebhook(props.webhook.id, {
          ...values,
          enabled,
        });
        if (error) throw new ServerError(error, "UpdateWebhookError");
        toast.success("Webhook updated");
        props.callback();
      } else {
        const { data, error } = await createWebhook({
          ...values,
          type,
          target: props.target,
        });
        if (error) throw new ServerError(error, "CreateWebhookError");
        toast.success("Webhook created");
        props.callback(data.secret);
      }
    } catch (error) {
      toast.error(`Failed to ${webhook ? "update" : "create"} webhook`, {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-4"
      >
        <FormElement
          name="name"
          label="Name"
          placeholder="Where do these notifications go?"
          rootClassName="max-w-full"
          isRequired
        />
        <FormElement
          name="type"
          label="Type"
          type="select"
          description={
            webhook ? "The type cannot be changed after creation." : undefined
          }
          options={[
            { label: "Discord embed", value: "discord" },
            { label: "Generic JSON", value: "generic" },
          ]}
          rootClassName="max-w-full"
          isDisabled={!!webhook}
        />
        <div className="flex flex-col gap-2">
          <FormElement
            name="url"
            label="URL"
            description={
              webhook ? `Current target: ${webhook.urlPreview}` : undefined
            }
            placeholder={
              webhook
                ? "Leave empty to keep the current URL"
                : type === "discord"
                  ? "https://discord.com/api/webhooks/..."
                  : "https://example.com/webhook"
            }
            rootClassName="max-w-full"
            isRequired={!webhook}
          />
          <p className="text-xs text-muted-foreground">
            Private and internal addresses are refused unless the operator
            allows them with <code>WEBHOOK_ALLOWED_PRIVATE_HOSTS</code> on the
            GBX service.
          </p>
        </div>
        <FormElement
          name="events"
          label="Events"
          type="pair-list"
          options={WEBHOOK_EVENTS.map((event) => ({
            label: `${event}: ${WEBHOOK_EVENT_DESCRIPTIONS[event]}`,
            value: event,
          }))}
          rootClassName="max-w-full"
          isRequired
        />
        {webhook && (
          <FormElement name="enabled" type="switch" placeholder="Enabled" />
        )}
        <Button
          type="submit"
          className="w-full mt-2"
          disabled={form.formState.isSubmitting}
        >
          {webhook ? <IconDeviceFloppy /> : <IconPlus />}
          {webhook ? "Save" : "Create webhook"}
        </Button>
      </form>
    </Form>
  );
}
