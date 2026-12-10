"use client";

import { saveControllerSettings } from "@/actions/controllers";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { queryKeys } from "@/lib/api-client/query";
import {
  CONTROLLERS,
  controllerSettingsSchema,
  keptOwners,
  type ControllerSettings,
  type ControllerSettingsView,
} from "@/lib/controllers/definitions";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconDeviceFloppy } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import PyplanetAdminList from "./pyplanet-admin-list";
import { useRestartConfirm } from "./use-restart-confirm";
import AdminLoginList from "./user-login-field";

export default function ControllerSettingsForm({
  serverId,
  view,
  willRestart,
}: {
  serverId: string;
  view: ControllerSettingsView;
  willRestart: boolean;
}) {
  const queryClient = useQueryClient();
  const form = useForm<ControllerSettings>({
    resolver: zodResolver(controllerSettingsSchema),
    defaultValues:
      view.settings.type === "minicontrol"
        ? { ...view.settings, secret: "" }
        : view.settings,
  });
  const { type } = view.settings;
  const { pyplanet } = view;
  useWatch({ control: form.control, name: "admins" });
  const droppedOwner = (values: ControllerSettings) =>
    !!pyplanet &&
    values.type === "pyplanet" &&
    keptOwners(pyplanet.owners, values.admins).length < pyplanet.owners.length;
  const isLive = (values: ControllerSettings) =>
    !!pyplanet?.live && !droppedOwner(values);
  const restarts = willRestart && !isLive(form.getValues());
  const { request, modal } = useRestartConfirm(restarts, () =>
    form.handleSubmit(onSubmit)(),
  );

  async function onSubmit(values: ControllerSettings) {
    try {
      const { error } = await saveControllerSettings(
        serverId,
        values,
        isLive(values),
      );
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
        onSubmit={form.handleSubmit((values) =>
          request(
            droppedOwner(values)
              ? "Removing or demoting an owner from the setup needs a restart."
              : pyplanet
                ? "After this, most admin changes apply without a restart."
                : "",
          ),
        )}
        className="flex max-w-xl flex-col gap-4"
        aria-busy={form.formState.isSubmitting}
      >
        <fieldset
          disabled={form.formState.isSubmitting}
          className="flex min-w-0 flex-col gap-4"
        >
          <div className="flex flex-col gap-1">
            {type === "pyplanet" ? (
              <PyplanetAdminList names={pyplanet?.names ?? {}} />
            ) : (
              <AdminLoginList name="admins" />
            )}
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
          {willRestart && (
            <p className="text-xs text-muted-foreground">
              {restarts
                ? "Saving restarts the controller."
                : "Changes apply right away, without a restart."}
            </p>
          )}
        </div>
      </form>
      {modal}
    </Form>
  );
}
