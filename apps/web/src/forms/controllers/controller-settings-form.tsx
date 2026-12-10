"use client";

import { saveControllerSettings } from "@/actions/controllers";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { StringList } from "@/forms/admin/cloud/quick-setup/controller-fields";
import { queryKeys } from "@/lib/api-client/query";
import {
  CONTROLLERS,
  controllerSettingsSchema,
  type ControllerSettings,
  type ControllerSettingsView,
} from "@/lib/controllers/definitions";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconDeviceFloppy } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm, type Resolver } from "react-hook-form";
import { toast } from "sonner";

// Empty list rows would fail the login check, so they go before validation
const withoutEmptyRows = (values: ControllerSettings): ControllerSettings => ({
  ...values,
  admins: (values.admins ?? []).map((a) => a.trim()).filter(Boolean),
});

const resolver: Resolver<ControllerSettings> = (values, context, options) =>
  zodResolver(controllerSettingsSchema)(
    withoutEmptyRows(values),
    context,
    options,
  );

export default function ControllerSettingsForm({
  serverId,
  view,
}: {
  serverId: string;
  view: ControllerSettingsView;
}) {
  const queryClient = useQueryClient();
  const form = useForm<ControllerSettings>({
    resolver,
    defaultValues:
      view.settings.type === "minicontrol"
        ? { ...view.settings, secret: "" }
        : view.settings,
  });
  const { type } = view.settings;

  async function onSubmit(values: ControllerSettings) {
    try {
      const { error } = await saveControllerSettings(serverId, values);
      if (error) throw new ServerError(error, "SaveControllerSettingsError");
      form.reset(
        values.type === "minicontrol" ? { ...values, secret: "" } : values,
      );
      await queryClient.invalidateQueries({
        queryKey: queryKeys.serverController.all(serverId),
      });
      toast.success("Controller settings saved");
    } catch (error) {
      toast.error("Failed to save controller settings", {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex max-w-xl flex-col gap-4"
        aria-busy={form.formState.isSubmitting}
      >
        <fieldset
          disabled={form.formState.isSubmitting}
          className="flex min-w-0 flex-col gap-4"
        >
          <div className="flex flex-col gap-1">
            <StringList
              name="admins"
              label="Admins"
              item="admin"
              placeholder="Enter admin login"
            />
            <p className="text-xs text-muted-foreground">
              {CONTROLLERS[type].adminsDescription}
            </p>
          </div>

          {type === "evosc" && (
            <>
              <FormElement
                name="mapCooldown"
                label="Map cooldown"
                type="number"
                description="Maps played before the same map can be queued again."
                min={0}
                max={1000}
              />
              <FormElement
                name="afkTimeout"
                label="AFK timeout (minutes)"
                type="number"
                description="Minutes before an idle player is moved to spectators."
                min={1}
                max={1440}
              />
              <FormElement
                name="announceJoins"
                type="switch"
                placeholder="Announce joins"
              />
              <FormElement
                name="announceLeaves"
                type="switch"
                placeholder="Announce leaves"
              />
            </>
          )}

          {type === "minicontrol" && (
            <>
              <FormElement
                name="contactInfo"
                label="Contact info"
                description="Contact information so Nadeo can reach you."
                rootClassName="max-w-full"
                isRequired
              />
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <FormElement
                  name="identifier"
                  label="Identifier"
                  placeholder="Trackmania API identifier"
                  rootClassName="max-w-full"
                  autoComplete="off"
                />
                <FormElement
                  name="secret"
                  label="Secret"
                  type="password"
                  placeholder={
                    view.hasSecret
                      ? "Stored, leave empty to keep it"
                      : "Trackmania API secret"
                  }
                  rootClassName="max-w-full"
                  autoComplete="new-password"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Trackmania API credentials, needed for the world records plugin.
                Clearing the identifier also removes the stored secret.
              </p>
            </>
          )}
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={form.formState.isSubmitting}>
            <IconDeviceFloppy />
            {form.formState.isSubmitting ? "Saving..." : "Save"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Saving restarts the controller.
          </p>
        </div>
      </form>
    </Form>
  );
}
