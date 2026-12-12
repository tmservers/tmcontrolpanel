"use client";

import { createApiToken } from "@/actions/database/api-keys";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Form } from "@/components/ui/form";
import { Label } from "@/components/ui/label";
import { useApiTokenTargets } from "@/hooks/use-api-keys";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconKey } from "@tabler/icons-react";
import {
  API_KEY_SCOPE_DESCRIPTIONS,
  scopesForKeyType,
} from "@tmcontrolpanel/shared";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  API_KEY_EXPIRY_OPTIONS,
  CreateApiTokenSchema,
  CreateApiTokenSchemaType,
} from "./create-api-key-schema";

export default function CreateApiTokenForm({
  callback,
}: {
  callback: (token: string) => void;
}) {
  const targets = useApiTokenTargets(true);
  const form = useForm<CreateApiTokenSchemaType>({
    resolver: zodResolver(CreateApiTokenSchema),
    defaultValues: {
      name: "",
      scopes: [],
      expiresIn: "90",
      serverIds: [],
      groupIds: [],
      fullAccess: false,
    },
  });
  const picked =
    form.watch("serverIds").length > 0 || form.watch("groupIds").length > 0;

  async function onSubmit(values: CreateApiTokenSchemaType) {
    try {
      const { data, error } = await createApiToken({
        name: values.name,
        scopes: values.scopes,
        serverIds: values.serverIds,
        groupIds: values.groupIds,
        fullAccess: values.fullAccess && !picked,
        expiresInDays:
          values.expiresIn === "never"
            ? null
            : (Number(values.expiresIn) as 30 | 90 | 365),
      });
      if (error) throw new ServerError(error, "CreateApiTokenError");
      toast.success("Token created");
      callback(data.token);
    } catch (error) {
      toast.error("Failed to create token", {
        description: getErrorMessage(error),
      });
    }
  }

  const toOptions = (items?: { id: string; name: string }[]) =>
    (items ?? []).map((item) => ({
      label: item.name,
      value: item.id,
      parseTmTags: true,
    }));

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-4"
      >
        <FormElement
          name="name"
          label="Name"
          rootClassName="max-w-full"
          placeholder="What will use this token?"
          isRequired
        />
        <FormElement
          name="scopes"
          label="Scopes"
          rootClassName="max-w-full"
          placeholder="Select what the token may do"
          type="multi-select"
          isRequired
          options={scopesForKeyType("user").map((scope) => ({
            label: `${scope}: ${API_KEY_SCOPE_DESCRIPTIONS[scope]}`,
            value: scope,
          }))}
        />
        <FormElement
          name="serverIds"
          label="Servers"
          description="Picking servers or groups limits the token to them. Picking only groups gives no direct server access."
          rootClassName="max-w-full"
          placeholder="All servers"
          type="multi-select"
          isLoading={targets.isPending}
          options={toOptions(targets.data?.servers)}
        />
        <FormElement
          name="groupIds"
          label="Groups"
          description="Picking only servers gives no group access."
          rootClassName="max-w-full"
          placeholder="All groups"
          type="multi-select"
          isLoading={targets.isPending}
          options={toOptions(targets.data?.groups)}
        />
        {targets.data?.requiresExplicitChoice && !picked && (
          <div className="flex items-start gap-2 rounded-md border border-destructive/50 p-3">
            <Checkbox
              id="full-access"
              className="mt-0.5"
              checked={form.watch("fullAccess")}
              onCheckedChange={(checked) =>
                form.setValue("fullAccess", checked === true)
              }
            />
            <Label htmlFor="full-access" className="flex flex-col items-start">
              <span>Full panel access</span>
              <span className="text-xs font-normal text-muted-foreground">
                You can reach every server, so this token will too. Pick servers
                or groups above, or tick this to confirm.
              </span>
            </Label>
          </div>
        )}
        <FormElement
          name="expiresIn"
          label="Expires"
          rootClassName="max-w-full"
          type="select"
          options={API_KEY_EXPIRY_OPTIONS.map((option) => ({ ...option }))}
        />
        <Button
          type="submit"
          className="w-full mt-2"
          disabled={form.formState.isSubmitting}
        >
          <IconKey />
          Create token
        </Button>
      </form>
    </Form>
  );
}
